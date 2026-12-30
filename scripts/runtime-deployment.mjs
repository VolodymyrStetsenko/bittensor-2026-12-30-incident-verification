#!/usr/bin/env node
/**
 * Recompute the first on-chain block of each listed runtime spec.
 *
 * Method:
 *   1. Read the halt block from chain_getHeader.
 *   2. For each spec S, binary-search the first block in [SEARCH_LOW, halt]
 *      whose state_getRuntimeVersion.specVersion is at least S.
 *   3. Confirm spec(first) == S and spec(first - 1) < S.
 *   4. Record block hash, spec, and Timestamp::Now for each first block.
 *
 * Replay reads only the hashed RPC cache. Live mode re-queries the archive
 * endpoint and does not rewrite the committed snapshot.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ApiPromise } from "@polkadot/api";
import { CachedHttpProvider } from "../lib/cached-provider.mjs";
import { utcFromMs } from "../lib/format.mjs";
import { readMode } from "../lib/mode.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DATA_ROOT = process.env.DATA_DIR || path.join(ROOT, "data");
const RESULTS = process.env.RESULTS_DIR || path.join(ROOT, "results");
const EXPECT = JSON.parse(fs.readFileSync(path.join(ROOT, "expectations", "incident.json"), "utf8"));
const RPC = process.env.BT_RPC || "https://archive.chain.opentensor.ai";
const { mode, live, offline } = readMode();
const SEARCH_LOW = EXPECT.runtimeDeployment.searchLow;
const SPECS = EXPECT.runtimeDeployment.specs;
const HALT = EXPECT.bittensor.haltBlock;

function fail(message) {
  console.error(`FAIL  ${message}`);
  process.exitCode = 1;
}

async function sample(api, block) {
  const hash = (await api.rpc.chain.getBlockHash(block)).toHex();
  const header = await api.rpc.chain.getHeader(hash);
  if (header.number.toNumber() !== block) {
    throw new Error(`header number ${header.number.toString()} does not match block ${block}`);
  }
  const runtime = await api.rpc.state.getRuntimeVersion(hash);
  const apiAt = await api.at(hash);
  const timestamp = Number((await apiAt.query.timestamp.now()).toString());
  return {
    block,
    hash,
    spec: runtime.specVersion.toNumber(),
    timeUtc: new Date(timestamp).toISOString(),
    timeUtcDisplay: utcFromMs(timestamp),
  };
}

async function firstBlockOf(api, spec, halt, probes) {
  let lo = SEARCH_LOW;
  let hi = halt;
  const low = await sample(api, lo);
  const high = await sample(api, hi);
  probes.push({ ...low, role: "search-low" }, { ...high, role: "halt" });
  if (low.spec >= spec) {
    throw new Error(`search low block ${lo} already reports spec ${low.spec}, which is not below ${spec}`);
  }
  if (high.spec < spec) {
    throw new Error(`halt block ${halt} reports spec ${high.spec}, so spec ${spec} is not reached`);
  }
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const midSample = await sample(api, mid);
    probes.push({ ...midSample, role: "binary-search", targetSpec: spec });
    if (midSample.spec >= spec) hi = mid;
    else lo = mid + 1;
  }
  const first = await sample(api, lo);
  const previous = await sample(api, lo - 1);
  probes.push({ ...first, role: "first-block", targetSpec: spec }, { ...previous, role: "previous-block", targetSpec: spec });
  if (first.spec !== spec) {
    throw new Error(`first block search for spec ${spec} landed on spec ${first.spec} at block ${first.block}`);
  }
  if (previous.spec >= spec) {
    throw new Error(`block ${previous.block} still reports spec ${previous.spec}, so ${first.block} is not the first ${spec} block`);
  }
  return { first, previous, probesForSpec: probes.filter((row) => row.targetSpec === spec || row.role === "search-low" || row.role === "halt") };
}

async function main() {
  const provider = new CachedHttpProvider({
    url: RPC,
    cacheDir: path.join(DATA_ROOT, "bittensor"),
    offline: offline && !live,
    live,
    minIntervalMs: live ? 80 : 0,
    userAgent: "bittensor-2026-12-30-incident-verification/1.0",
  });
  const api = await ApiPromise.create({ provider, noInitWarn: true });
  const haltHeader = await api.rpc.chain.getHeader();
  const halt = haltHeader.number.toNumber();
  if (halt !== HALT) {
    throw new Error(`chain head ${halt} is not the pinned halt block ${HALT}`);
  }

  const probes = [];
  const deployments = [];
  for (const spec of SPECS) {
    const found = await firstBlockOf(api, spec, halt, probes);
    deployments.push({
      spec,
      firstBlock: found.first.block,
      hash: found.first.hash,
      timeUtc: found.first.timeUtc,
      previousBlock: found.previous.block,
      previousSpec: found.previous.spec,
    });
    const pinned = EXPECT.runtimeDeployment.firstBlocks?.[String(spec)];
    if (pinned && pinned.block !== found.first.block) {
      fail(`spec ${spec} first block ${found.first.block} != pinned ${pinned.block}`);
    }
    if (pinned && pinned.hash !== found.first.hash) {
      fail(`spec ${spec} first-block hash ${found.first.hash} != pinned ${pinned.hash}`);
    }
    console.log(`  PASS  spec ${spec} first appears at block ${found.first.block} (${found.first.timeUtc})`);
  }

  const haltSample = await sample(api, halt);
  if (haltSample.spec !== EXPECT.bittensor.specVersion) {
    fail(`halt spec ${haltSample.spec} != pinned ${EXPECT.bittensor.specVersion}`);
  } else {
    console.log(`  PASS  halt block ${halt} remains spec ${haltSample.spec}`);
  }

  const report = {
    note: "First block observed at each spec version, found by binary search on state_getRuntimeVersion. This is on-chain deployment, not the GitHub release time.",
    method: {
      mode,
      endpoint: live ? RPC : "data/bittensor cache",
      searchLow: SEARCH_LOW,
      haltBlock: halt,
      rpc: ["chain_getHeader", "chain_getBlockHash", "state_getRuntimeVersion", "Timestamp::Now"],
    },
    samples: [
      ...deployments.map((row) => ({
        block: row.firstBlock,
        spec: row.spec,
        timeUtc: row.timeUtc,
        hash: row.hash,
      })),
      {
        block: haltSample.block,
        spec: haltSample.spec,
        timeUtc: haltSample.timeUtc,
        hash: haltSample.hash,
      },
    ],
    deployments,
    halt: haltSample,
    probeCount: probes.length,
    probes,
  };

  fs.mkdirSync(RESULTS, { recursive: true });
  fs.writeFileSync(path.join(RESULTS, "runtime-deployment.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`wrote runtime-deployment.json from ${mode} mode; ${deployments.length} spec transitions; ${probes.length} probes`);
  console.log(`cache hits ${provider.hits}, misses ${provider.misses}`);
  await api.disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
