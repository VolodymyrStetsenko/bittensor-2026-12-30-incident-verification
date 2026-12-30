import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./helpers.mjs";

test("each cached release lockfile still pins risc0-zkvm 3.1.0", () => {
  const timeline = spawnSync(process.execPath, ["--max-old-space-size=4096", path.join(ROOT, "scripts", "runtime-deployment.mjs")], {
    cwd: ROOT,
    env: { ...process.env, MODE: "replay", OFFLINE: "1" },
    encoding: "utf8",
  });
  assert.equal(timeline.status, 0, timeline.stdout + timeline.stderr);
  const run = spawnSync(process.execPath, [path.join(ROOT, "scripts", "patch-adoption.mjs")], {
    cwd: ROOT,
    env: { ...process.env, MODE: "replay", OFFLINE: "1" },
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const report = JSON.parse(fs.readFileSync(path.join(ROOT, "results", "patch-adoption.json"), "utf8"));
  assert.equal(report.releases.length, 10);
  assert.ok(report.releases.every((row) => row.risc0Zkvm === "3.1.0"));
  const after = report.releases.filter((row) => row.publishedAfterAdvisory).map((row) => row.tag);
  assert.deepEqual(after, ["v507", "v508", "v509", "v600", "v601", "v602", "v603", "v604"]);
  const v604 = report.releases.find((row) => row.tag === "v604");
  assert.equal(v604.firstBlock, 9830527);
  assert.equal(v604.commit, "c8bd005c7df37d4144a8d11881c51f6cfd2392d1");
});
