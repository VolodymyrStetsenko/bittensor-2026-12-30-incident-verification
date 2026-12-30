#!/usr/bin/env node
/**
 * Live sample: bypass the cache, re-fetch a fixed set of historical reads,
 * and compare them with the snapshot expectations. Does not rewrite the snapshot.
 */
import { ApiPromise } from "@polkadot/api";
import { CachedHttpProvider } from "../lib/cached-provider.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const expect = JSON.parse(fs.readFileSync(path.join(root, "expectations", "incident.json"), "utf8"));
const provider = new CachedHttpProvider({
  url: "https://archive.chain.opentensor.ai",
  cacheDir: path.join(root, "data", "bittensor"),
  live: true,
  offline: false,
});
const api = await ApiPromise.create({ provider, noInitWarn: true });
const mismatches = [];
for (const migration of expect.bittensor.migrations) {
  const hash = await api.rpc.chain.getBlockHash(migration.block);
  const block = await api.rpc.chain.getBlock(hash);
  const extrinsic = block.block.extrinsics[migration.extrinsicIndex];
  if (extrinsic.hash.toHex() !== migration.extrinsicHash) {
    mismatches.push(`extrinsic hash ${migration.block}`);
  }
  if (extrinsic.method.args[0].toString() !== migration.account) {
    mismatches.push(`account ${migration.block}`);
  }
}
const haltHash = await api.rpc.chain.getBlockHash(expect.bittensor.haltBlock);
const spec = (await api.rpc.state.getRuntimeVersion(haltHash)).specVersion.toNumber();
if (spec !== expect.bittensor.specVersion) mismatches.push(`halt spec ${spec}`);
await api.disconnect();

const eth = new CachedHttpProvider({
  url: "https://cloudflare-eth.com",
  fallbackUrls: ["https://ethereum.publicnode.com", "https://eth.drpc.org"],
  cacheDir: path.join(root, "data", "ethereum"),
  live: true,
  minIntervalMs: 200,
});
const chainId = Number(await eth.send("eth_chainId", []));
if (chainId !== 1) mismatches.push(`eth chain id ${chainId}`);
const bal = BigInt(await eth.send("eth_getBalance", [expect.ethereum.seller, `0x${expect.ethereum.sellerEthBlockAt0640.toString(16)}`]));
if (bal !== BigInt(expect.ethereum.sellerEthWeiAt0640Block)) mismatches.push(`seller balance ${bal}`);

if (mismatches.length) {
  console.error(mismatches.join("\n"));
  process.exit(1);
}
console.log("live sample matches snapshot expectations");
