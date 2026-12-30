import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ROOT, copySnapshot, readGzJson, rewriteManifest, writeGzJson } from "./helpers.mjs";

function cacheKey(method, params) {
  return createHash("sha256").update(JSON.stringify({ method, params })).digest("hex");
}

function runScript(script, dataDir, resultsDir) {
  return spawnSync(process.execPath, ["--max-old-space-size=4096", path.join(ROOT, script)], {
    cwd: ROOT,
    env: {
      ...process.env,
      MODE: "replay",
      OFFLINE: "1",
      DATA_DIR: dataDir,
      RESULTS_DIR: resultsDir,
    },
    encoding: "utf8",
  });
}

test("a tampered spec version fails the runtime deployment replay", () => {
  const dir = copySnapshot();
  const dataDir = path.join(dir, "data");
  const resultsDir = path.join(dir, "results");
  fs.mkdirSync(resultsDir);
  const hashFile = path.join(
    dataDir,
    "bittensor",
    "chain_getBlockHash",
    `${cacheKey("chain_getBlockHash", [9830527])}.json.gz`,
  );
  const hash = readGzJson(hashFile);
  const runtimeFile = path.join(
    dataDir,
    "bittensor",
    "state_getRuntimeVersion",
    `${cacheKey("state_getRuntimeVersion", [hash])}.json.gz`,
  );
  const runtime = readGzJson(runtimeFile);
  runtime.specVersion = 603;
  writeGzJson(runtimeFile, runtime);
  rewriteManifest(dataDir);
  const result = runScript("scripts/runtime-deployment.mjs", dataDir, resultsDir);
  assert.notEqual(result.status, 0, `tampered spec version was accepted:\n${result.stdout}\n${result.stderr}`);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a removed GitHub release record fails the patch-adoption replay", () => {
  const dir = copySnapshot();
  const dataDir = path.join(dir, "data");
  const resultsDir = path.join(dir, "results");
  fs.mkdirSync(resultsDir);
  fs.rmSync(path.join(dataDir, "github", "releases", "release-v604.json"));
  rewriteManifest(dataDir);
  const timeline = runScript("scripts/runtime-deployment.mjs", dataDir, resultsDir);
  assert.equal(timeline.status, 0, timeline.stdout + timeline.stderr);
  const run = runScript("scripts/patch-adoption.mjs", dataDir, resultsDir);
  assert.notEqual(run.status, 0, `removed release record was accepted:\n${run.stdout}\n${run.stderr}`);
  fs.rmSync(dir, { recursive: true, force: true });
});
