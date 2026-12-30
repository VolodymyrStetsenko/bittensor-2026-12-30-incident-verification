#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildManifest } from "../lib/manifest.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dataDir = path.join(root, "data");
const manifest = buildManifest({
  dataDir,
  meta: {
    snapshotId: "bittensor-2026-12-30-rpc-cache",
    collector: "verify.mjs, verify-eth.mjs, and runtime-deployment.mjs cache writer",
    fetchTimestamps:
      "Per-response fetch timestamps were not recorded when the cache was written. Integrity is the SHA-256 of each cached file. manifestBuiltAt is the manifest build time, not the fetch time.",
    manifestBuiltAt: new Date().toISOString(),
    networks: {
      bittensor: {
        name: "Bittensor",
        genesisHash: "0x2f0555cc76fc2840a25a6ea3b9637146806f1f44b090c175ffde2a7e5ab36c03",
        endpoint: "https://archive.chain.opentensor.ai",
        scanFrom: 9832900,
        scanTo: 9833943,
      },
      ethereum: {
        chainId: 1,
        endpoint: "https://ethereum.publicnode.com",
        fromBlock: 26739999,
        toBlock: 26742977,
      },
    },
  },
});
const out = path.join(dataDir, "manifest.json");
fs.writeFileSync(out, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${out} (${manifest.fileCount} files)`);
