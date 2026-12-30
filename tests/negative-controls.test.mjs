import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { copySnapshot, readGzJson, rewriteManifest, runVerifier, walk, writeGzJson } from "./helpers.mjs";

// Each control copies the real snapshot, changes one fact, rebuilds that copy's
// manifest, and requires the verifier to exit non-zero. A green exit is a test failure.

function control(name, mutate, script) {
  test(name, () => {
    const dir = copySnapshot();
    const dataDir = path.join(dir, "data");
    const resultsDir = path.join(dir, "results");
    fs.mkdirSync(resultsDir);
    mutate(dataDir);
    rewriteManifest(dataDir);
    const run = runVerifier(script, dataDir, resultsDir);
    assert.notEqual(run.status, 0, `${name} was accepted:\n${run.stdout}\n${run.stderr}`);
    fs.rmSync(dir, { recursive: true, force: true });
  });
}

function ethLogs(dataDir) {
  return walk(path.join(dataDir, "ethereum", "eth_getLogs")).filter((file) => file.endsWith(".json.gz"));
}

control("removing one CoW trade fails the Ethereum verifier", (dataDir) => {
  for (const file of ethLogs(dataDir)) {
    const logs = readGzJson(file);
    const index = logs.findIndex((log) => log.topics?.[0] === "0xa07a543ab8a018198e99ca0184c93fe9050a79400a0a723441f84de1d972cc17");
    if (index >= 0) {
      logs.splice(index, 1);
      writeGzJson(file, logs);
      return;
    }
  }
  throw new Error("no CoW trade log found");
}, "verify-eth.mjs");

control("duplicating one CoW trade fails the Ethereum verifier", (dataDir) => {
  for (const file of ethLogs(dataDir)) {
    const logs = readGzJson(file);
    const trade = logs.find((log) => log.topics?.[0] === "0xa07a543ab8a018198e99ca0184c93fe9050a79400a0a723441f84de1d972cc17");
    if (trade) {
      logs.push(trade);
      writeGzJson(file, logs);
      return;
    }
  }
  throw new Error("no CoW trade log found");
}, "verify-eth.mjs");

control("dropping stake runtime-call responses fails the Bittensor verifier", (dataDir) => {
  const dir = path.join(dataDir, "bittensor", "state_call");
  let removed = 0;
  for (const file of walk(dir)) {
    const value = readGzJson(file);
    // StakeInfoRuntimeApi responses are SCALE vectors. Metadata responses are much larger.
    if (typeof value === "string" && value.startsWith("0x04") && value.length < 10000) {
      fs.rmSync(file);
      removed += 1;
    }
  }
  if (!removed) throw new Error("no stake runtime-call response found");
}, "verify.mjs");

control("dropping historical ETH balance responses fails the Ethereum verifier", (dataDir) => {
  const dir = path.join(dataDir, "ethereum", "eth_getBalance");
  for (const file of walk(dir)) fs.rmSync(file);
}, "verify-eth.mjs");

control("a tampered block hash fails the Bittensor verifier", (dataDir) => {
  const dir = path.join(dataDir, "bittensor", "chain_getBlockHash");
  const file = walk(dir).find((item) => item.endsWith(".json.gz"));
  writeGzJson(file, `0x${"11".repeat(32)}`);
}, "verify.mjs");

control("a broken parentHash link fails the Bittensor verifier", (dataDir) => {
  const dir = path.join(dataDir, "bittensor", "chain_getBlock");
  for (const file of walk(dir)) {
    const block = readGzJson(file);
    if (block?.block?.header?.parentHash) {
      block.block.header.parentHash = `0x${"22".repeat(32)}`;
      writeGzJson(file, block);
      return;
    }
  }
  throw new Error("no block header found");
}, "verify.mjs");

control("an altered free-balance transfer amount fails the Bittensor verifier", (dataDir) => {
  // Events are SCALE-encoded. Flip one byte in the events storage payload for a
  // block that contains a bound-account transfer. The pinned total must not survive.
  const dir = path.join(dataDir, "bittensor", "state_getStorage");
  let changed = 0;
  for (const file of walk(dir)) {
    const value = readGzJson(file);
    if (typeof value === "string" && value.length > 2000) {
      const chars = value.split("");
      const at = Math.min(chars.length - 3, 400);
      chars[at] = chars[at] === "a" ? "b" : "a";
      writeGzJson(file, chars.join(""));
      changed += 1;
      if (changed === 1) return;
    }
  }
  throw new Error("no events payload found");
}, "verify.mjs");

control("removing a migrateWithCommitment event payload fails the Bittensor verifier", (dataDir) => {
  // Drop the events storage responses. The binding-event match is then impossible.
  const dir = path.join(dataDir, "bittensor", "state_getStorage");
  let removed = 0;
  for (const file of walk(dir)) {
    const value = readGzJson(file);
    if (typeof value === "string" && value.length > 200) {
      fs.rmSync(file);
      removed += 1;
    }
  }
  if (!removed) throw new Error("no events storage removed");
}, "verify.mjs");
