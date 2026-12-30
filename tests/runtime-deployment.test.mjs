import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./helpers.mjs";

test("replay regenerates the runtime deployment timeline from the hashed cache", () => {
  const results = fs.mkdtempSync(path.join(ROOT, "results-test-timeline-"));
  const run = spawnSync(process.execPath, ["--max-old-space-size=4096", path.join(ROOT, "scripts", "runtime-deployment.mjs")], {
    cwd: ROOT,
    env: { ...process.env, MODE: "replay", OFFLINE: "1", RESULTS_DIR: results },
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const report = JSON.parse(fs.readFileSync(path.join(results, "runtime-deployment.json"), "utf8"));
  const spec604 = report.deployments.find((row) => row.spec === 604);
  assert.equal(spec604.firstBlock, 9830527);
  assert.equal(spec604.hash, "0x4cffffae6f65c83f0faa62ef24c1193990b15e43cd321c7e6cc57299b8add4d2");
  assert.equal(report.halt.block, 9833943);
  assert.equal(report.halt.spec, 604);
  fs.rmSync(results, { recursive: true, force: true });
});
