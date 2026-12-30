import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { buildManifest } from "../lib/manifest.mjs";

export const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

export function copySnapshot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bt-verify-"));
  fs.cpSync(path.join(ROOT, "data"), path.join(dir, "data"), { recursive: true });
  return dir;
}

export function rewriteManifest(dataDir) {
  const manifest = buildManifest({
    dataDir,
    meta: { snapshotId: "negative-control-copy", fetchTimestamps: "control copy" },
  });
  fs.writeFileSync(path.join(dataDir, "manifest.json"), `${JSON.stringify(manifest)}\n`);
}

export function readGzJson(file) {
  return JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString("utf8"));
}

export function writeGzJson(file, value) {
  fs.writeFileSync(file, zlib.gzipSync(Buffer.from(JSON.stringify(value))));
}

export function walk(dir) {
  const out = [];
  const stack = [dir];
  while (stack.length) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else out.push(full);
    }
  }
  return out;
}

export function runVerifier(script, dataDir, resultsDir) {
  const result = spawnSync(process.execPath, ["--max-old-space-size=4096", path.join(ROOT, script)], {
    cwd: ROOT,
    env: {
      ...process.env,
      MODE: "replay",
      OFFLINE: "1",
      DATA_DIR: dataDir,
      RESULTS_DIR: resultsDir,
      VERIFY_MANIFEST: "1",
    },
    encoding: "utf8",
  });
  return result;
}
