import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT, runVerifier } from "./helpers.mjs";

// End-to-end replay of the committed snapshot. This is the publication check:
// the verifier must accept the real cache and match the pinned totals.

test("Bittensor replay accepts the snapshot and matches pinned totals", () => {
  const results = fs.mkdtempSync(path.join(ROOT, "results-test-"));
  const run = runVerifier("verify.mjs", path.join(ROOT, "data"), results);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /0 failed, 0 incomplete/);
  assert.match(run.stdout, /195013593005253/);
  fs.rmSync(results, { recursive: true, force: true });
});

test("Ethereum replay accepts the snapshot and matches the pinned CoW total", () => {
  const results = fs.mkdtempSync(path.join(ROOT, "results-test-eth-"));
  const run = runVerifier("verify-eth.mjs", path.join(ROOT, "data"), results);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /5910264187026003134022 wei/);
  fs.rmSync(results, { recursive: true, force: true });
});
