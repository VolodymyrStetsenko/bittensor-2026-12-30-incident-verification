import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { verifyManifest } from "../lib/manifest.mjs";
import { ROOT, copySnapshot, walk } from "./helpers.mjs";

// The committed manifest must match every cached file. A one-byte change must fail.

test("committed snapshot manifest matches every cached file", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "manifest.json"), "utf8"));
  const problems = verifyManifest(manifest, path.join(ROOT, "data"));
  assert.deepEqual(problems, []);
  assert.equal(manifest.networks.bittensor.genesisHash, "0x2f0555cc76fc2840a25a6ea3b9637146806f1f44b090c175ffde2a7e5ab36c03");
  assert.equal(manifest.networks.ethereum.chainId, 1);
});

test("a flipped cache byte fails the manifest check", () => {
  const dir = copySnapshot();
  const dataDir = path.join(dir, "data");
  const file = walk(path.join(dataDir, "bittensor")).find((item) => item.endsWith(".json.gz"));
  const bytes = fs.readFileSync(file);
  bytes[10] ^= 0xff;
  fs.writeFileSync(file, bytes);
  const manifest = JSON.parse(fs.readFileSync(path.join(dataDir, "manifest.json"), "utf8"));
  const problems = verifyManifest(manifest, dataDir);
  assert.ok(problems.some((problem) => problem.startsWith("hash mismatch")));
  fs.rmSync(dir, { recursive: true, force: true });
});
