"""Replay the saved observations. Only --live reads the network."""
import argparse
import csv
import datetime as dt
import hashlib
import json
import re
from pathlib import Path

from collect import ARCHIVE, SECOND, CHECKS, GENESIS, WINDOW, collect, require

ROOT = Path(__file__).resolve().parent
HASH = re.compile(r"0x[0-9a-f]{64}")
ANCHOR = "0xedcf77820c8291136729b945be397088f0a70ce5f64501a39514fa6a9777fe49"
OLD_CODE = "0xd64f4d424435dc3fe6938f9ffaea60394fc3f2aff4640241715c7f7e143dbcaf"
COLUMNS = ["height", "hash", "parent_hash", "timestamp_ms", "spec", "code_hash"]


def saved():
    lines = (ROOT / "SHA256SUMS").read_text().splitlines()
    require(len(lines) == 2, "manifest size")
    for line, expected in zip(lines, ("states.csv", "evidence.json")):
        digest, name = line.split("  ")
        require(name == expected, "manifest name")
        require(hashlib.sha256((ROOT / name).read_bytes()).hexdigest() == digest, name)
    data = json.loads((ROOT / "evidence.json").read_text())
    with (ROOT / "states.csv").open(newline="") as f:
        reader = csv.reader(f)
        require(next(reader) == COLUMNS, "columns")
        data["primary"]["rows"] = [[int(n), h, parent, int(ms), int(spec), code]
                                   for n, h, parent, ms, spec, code in reader]
    return data


def verify(data):
    for key, url in (("primary", ARCHIVE), ("crosscheck", SECOND)):
        node = data[key]
        require(node["endpoint"] == url and node["genesis"] == GENESIS, "chain")
        require(node["finalized_height"] >= WINDOW[-1] and HASH.fullmatch(node["finalized_hash"]),
                "finality coverage")
    rows = data["primary"]["rows"]
    require([r[0] for r in rows] == list(WINDOW), "incomplete or unordered window")
    require(rows[0][1] == ANCHOR and rows[0][3] == 1798611768000, "snapshot anchor")
    require(len({r[1] for r in rows}) == len(rows), "duplicate hash")
    runs = []
    for i, (n, h, parent, ms, spec, code) in enumerate(rows):
        require(all(HASH.fullmatch(s) for s in (h, parent, code)), "hash format")
        if i:
            require(parent == rows[i-1][1] and ms > rows[i-1][3], f"continuity {n}")
        if not runs or spec != runs[-1][0]:
            runs.append([spec, n, n, code])
        require(runs[-1][3] == code, f"code changed at {n}")
        runs[-1][2] = n
    require([r[:3] for r in runs] == [[604, 9833943, 9834081], [606, 9834082, 9834221],
                                     [607, 9834222, 9834223]], "runtime interval")
    require(runs[0][3] == OLD_CODE and len({r[3] for r in runs}) == 3, "code transitions")
    require([r for r in rows if r[0] in CHECKS] == data["crosscheck"]["rows"],
            "secondary observations")
    pr = data["github"]["pr"]
    tags = data["github"]["releases"]
    require(pr["number"] == 3606 and len(tags) == 2, "source count")
    require(pr["commits"] == [t["commit"] for t in tags], "tag / PR mismatch")
    require(pr["created_at"] == "2026-12-30T11:44:39Z" and
            pr["merged_at"] == "2026-12-30T11:55:40Z", "PR times")
    elapsed = []
    for (version, start, _, digest), record in zip(runs[1:], tags):
        raw = data["code"][str(start)]
        require(raw["size"] > 0 and digest == raw["blake2b256"] == pr["hashes"][str(version)],
                f"code hash {version}")
        require(record["tag"] == f"v{version}" and record["block"] == start, "release boundary")
        require(record["risc0-zkvm"] == ["3.1.0"], "lockfile")
        require(re.fullmatch("[0-9a-f]{64}", record["lock_sha256"]), "lock digest")
        block_ms = rows[start - WINDOW.start][3]
        t = dt.datetime(1970, 1, 1, tzinfo=dt.UTC) + dt.timedelta(milliseconds=block_ms)
        published = dt.datetime.fromisoformat(record["published_at"])
        require(dt.datetime.fromisoformat(pr["merged_at"]) < published, "release before merge")
        elapsed.append(str(published - t))
    require(elapsed == ["7:35:55", "7:17:38"], "release intervals")
    return runs, elapsed


def compare(old, new):
    verify(new)
    for key in ("primary", "crosscheck"):
        require(new[key]["rows"] == old[key]["rows"], f"{key} changed")
    for key in ("github", "code"):
        require(new[key] == old[key], f"{key} changed")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true")
    args = parser.parse_args()
    data = saved()
    runs, elapsed = verify(data)
    for version, start, end, digest in runs:
        print(f"{version} {start}..{end} ({end-start+1} states) {digest}")
    print("GitHub publication minus block timestamp", *elapsed)
    print(f"Offline OK. {len(WINDOW)} states, {len(WINDOW)-1} parent links, "
          f"{len(CHECKS)} cross-checks, 2 PR code hash matches.")
    if args.live:
        compare(data, collect())
        print("Live OK. Historical fields match the snapshot.")


if __name__ == "__main__":
    main()
