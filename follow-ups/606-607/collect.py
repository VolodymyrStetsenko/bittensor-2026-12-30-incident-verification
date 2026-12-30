"""Collect public historical RPC fields and GitHub metadata. Print JSON to stdout."""
from concurrent.futures import ThreadPoolExecutor
import datetime as dt
import hashlib
import json
import re
import sys
import time
import tomllib
import urllib.error
import urllib.request

ARCHIVE = "https://archive.chain.opentensor.ai"
SECOND = "https://rpc.blockmachine.io"
API = "https://api.github.com/repos/RaoFoundation/subtensor"
RAW = "https://raw.githubusercontent.com/RaoFoundation/subtensor"
GENESIS = "0x2f0555cc76fc2840a25a6ea3b9637146806f1f44b090c175ffde2a7e5ab36c03"
TIMESTAMP = "0xf0c365c3cf59d671eb72da0e7a4113c49f1f0515f462cdcf84e0f1d6045dfcbb"
CODE = "0x3a636f6465"
WINDOW = range(9833943, 9834224)
CHECKS = [9833943, 9834081, 9834082, 9834083, 9834221, 9834222, 9834223]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def utc():
    return dt.datetime.now(dt.UTC).isoformat(timespec="seconds")


def read(url, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(url, data, {"Content-Type": "application/json",
                                             "User-Agent": "runtime-timeline/1"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                raw = r.read(32 * 1024 * 1024)
                require(len(raw) < 32 * 1024 * 1024, "oversized reply")
                return raw
        except (TimeoutError, urllib.error.URLError) as exc:
            if attempt == 2 or (isinstance(exc, urllib.error.HTTPError)
                                and exc.code not in (502, 503, 504)):
                raise
            print("Retry", url, type(exc).__name__, file=sys.stderr)
            time.sleep(2 ** (attempt + 1))


def rpc(url, calls):
    query = [dict(jsonrpc="2.0", id=i, method=m, params=p)
             for i, (m, p) in enumerate(calls, 1)]
    replies = json.loads(read(url, query))
    require(isinstance(replies, list) and len(replies) == len(query),
            ("batch count", len(query), str(replies)[:140]))
    result = []
    for q, answer in zip(query, sorted(replies, key=lambda a: a["id"])):
        require(answer["jsonrpc"] == "2.0" and answer["id"] == q["id"]
                and "error" not in answer and answer.get("result") is not None,
                (q, answer.get("error")))
        result.append(answer["result"])
    return result


def chain(url, numbers):
    genesis, final = rpc(url, [("chain_getBlockHash", [0]), ("chain_getFinalizedHead", [])])
    require(genesis == GENESIS, "unexpected chain")
    head = int(rpc(url, [("chain_getHeader", [final])])[0]["number"], 16)
    require(head >= max(numbers), "finalized head behind sample")

    def sample(group):
        rows = []
        hashes = rpc(url, [("chain_getBlockHash", [n]) for n in group])
        result = rpc(url, [call for h in hashes for call in (
            ("chain_getHeader", [h]), ("state_getRuntimeVersion", [h]),
            ("state_getStorageHash", [CODE, h]), ("state_getStorage", [TIMESTAMP, h]))])
        for j, (n, h) in enumerate(zip(group, hashes)):
            header, runtime, digest, stamp = result[j * 4:j * 4 + 4]
            require(int(header["number"], 16) == n, "header height")
            require(re.fullmatch(r"0x[0-9a-f]{16}", stamp), "Timestamp.Now encoding")
            ms = int.from_bytes(bytes.fromhex(stamp[2:]), "little")
            rows.append([n, h, header["parentHash"], ms, runtime["specVersion"], digest])
        return rows

    rows = []
    size = 12 if url == ARCHIVE else 3
    groups = [numbers[i:i + size] for i in range(0, len(numbers), size)]
    with ThreadPoolExecutor(max_workers=3) as workers:
        for part in workers.map(sample, groups):
            rows.extend(part)
            print(url, len(rows), "/", len(numbers), file=sys.stderr, flush=True)
    return {"endpoint": url, "genesis": genesis, "finalized_height": head,
            "finalized_hash": final, "rows": rows}


def code_at(url, h):
    value = rpc(url, [("state_getStorage", [CODE, h])])[0]
    content = bytes.fromhex(value.removeprefix("0x"))
    require(content, "empty code")
    return {"size": len(content),
            "blake2b256": "0x" + hashlib.blake2b(content, digest_size=32).hexdigest()}


def collect_chain():
    start = utc()
    primary = chain(ARCHIVE, WINDOW)
    other = chain(SECOND, CHECKS)
    require(other["rows"] == [r for r in primary["rows"] if r[0] in CHECKS],
            "endpoint disagreement")

    def digests(url):
        return {str(n): code_at(url, h) for n, h, *_ in other["rows"]
                if n in (9834082, 9834222)}

    with ThreadPoolExecutor(max_workers=2) as workers:
        computed, comparison = workers.map(digests, (ARCHIVE, SECOND))
    require(computed == comparison, "raw code digest disagreement")
    return {"rpc_started": start, "rpc_ended": utc(), "primary": primary,
            "crosscheck": other, "code": computed}


def github():
    def get(path):
        return json.loads(read(API + path))

    def release(v):
        tag = "v" + str(v)
        record = get("/releases/tags/" + tag)
        ref = get("/git/ref/tags/" + tag)
        require(ref["ref"] == "refs/tags/" + tag and ref["object"]["type"] == "commit",
                "unexpected tag")
        sha = ref["object"]["sha"]
        require(record["tag_name"] == tag and not record["draft"], "release tag")
        match = re.search(r"Runtime (\d+), built from ([0-9a-f]{40}) and finalized "
                          r"on mainnet from block (\d+)\.", record["body"])
        require(match and match[1] == str(v) and match[2] == sha, "release metadata")
        raw = read(f"{RAW}/{sha}/Cargo.lock")
        packages = tomllib.loads(raw.decode())["package"]
        versions = [p["version"] for p in packages if p["name"] == "risc0-zkvm"]
        return {"tag": tag, "commit": sha, "published_at": record["published_at"],
                "block": int(match[3]), "risc0-zkvm": versions,
                "lock_sha256": hashlib.sha256(raw).hexdigest()}

    pr = get("/pulls/3606")
    revisions = get("/pulls/3606/commits")
    require(pr["merged"] and pr["commits"] == len(revisions) == 2, "PR commits")
    pairs = re.findall(r"(60[67]): `(0x[0-9a-f]{64})`", pr["body"])
    require(len(pairs) == 2 and len(dict(pairs)) == 2, "PR hash list")
    with ThreadPoolExecutor(max_workers=2) as pool:
        tags = list(pool.map(release, (606, 607)))
    return {"pr": {"number": pr["number"], "created_at": pr["created_at"],
                   "merged_at": pr["merged_at"], "merge_commit": pr["merge_commit_sha"],
                   "commits": [entry["sha"] for entry in revisions], "hashes": dict(pairs)},
            "releases": tags}


def collect():
    with ThreadPoolExecutor(max_workers=2) as workers:
        source_data = workers.submit(github)
        history = collect_chain()
        history["github"] = source_data.result()
    return history


if __name__ == "__main__":
    print(json.dumps(collect(), separators=(",", ":")))
