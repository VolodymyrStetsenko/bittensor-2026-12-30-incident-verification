import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./helpers.mjs";

// Structural proof parse. This test does not verify STARK integrity.

test("six cached proofs share tag, journal layout, commitment, and genesis", () => {
  const run = spawnSync(process.execPath, [path.join(ROOT, "scripts", "inspect-proofs.mjs")], {
    cwd: ROOT,
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const report = JSON.parse(fs.readFileSync(path.join(ROOT, "results", "proof-structure.json"), "utf8"));
  assert.equal(report.proofs.length, 6);
  assert.equal(report.journalsUnique, 6);
  assert.equal(report.trailersIdentical, true);
  for (const proof of report.proofs) {
    assert.equal(proof.proofBytes, 223298);
    assert.equal(proof.tag, 1);
    assert.equal(proof.journalLengthPrefix, 98);
    assert.equal(proof.classicalScheme, 0);
    assert.equal(proof.algorithmByte, 1);
    assert.equal(proof.commitmentHash, report.expectedByV604Source.commitmentHash);
    assert.equal(proof.genesisHash, report.expectedByV604Source.genesisHash);
  }
});
