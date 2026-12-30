#!/usr/bin/env node
/**
 * Structural read of the six cached migration proofs.
 * This does not verify receipt integrity and does not modify any proof.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ApiPromise } from "@polkadot/api";
import { decodeAddress } from "@polkadot/util-crypto";
import { CachedHttpProvider } from "../lib/cached-provider.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BLOCKS = [9832964, 9833544, 9833666, 9833678, 9833777, 9833874];
const GENESIS = "2f0555cc76fc2840a25a6ea3b9637146806f1f44b090c175ffde2a7e5ab36c03";
const COMMIT = "6d02bcd2e91844ba383cf7cead4b44d3d5764f2648b1f4a72354711b1cbbfb72";

const provider = new CachedHttpProvider({
  url: "https://archive.chain.opentensor.ai",
  cacheDir: path.join(ROOT, "data", "bittensor"),
  offline: true,
});
const api = await ApiPromise.create({ provider, noInitWarn: true });
const rows = [];
for (const block of BLOCKS) {
  const hash = await api.rpc.chain.getBlockHash(block);
  const signed = await api.rpc.chain.getBlock(hash);
  const extrinsic = signed.block.extrinsics.find((item) => item.method.section === "pqKeys");
  const proof = Buffer.from(extrinsic.method.args[2].toU8a(true));
  const address = Buffer.from(decodeAddress(extrinsic.method.args[0].toString()));
  const offset = proof.indexOf(address);
  const journal = proof.subarray(offset, offset + 98);
  const lengthPrefix = proof.subarray(offset - 4, offset).readUInt32LE(0);
  rows.push({
    block,
    account: extrinsic.method.args[0].toString(),
    proofBytes: proof.length,
    tag: proof[0],
    journalOffset: offset,
    journalLengthPrefix: lengthPrefix,
    classicalScheme: journal[32],
    algorithmByte: journal[33],
    commitmentHash: journal.subarray(34, 66).toString("hex"),
    genesisHash: journal.subarray(66, 98).toString("hex"),
    trailerHex: proof.subarray(offset + 98).toString("hex"),
    journalHex: journal.toString("hex"),
  });
}
await api.disconnect();

const report = {
  note: "Structural parse only. Receipt integrity was not verified. Image-id SHA-256 bytes were not searched as proof of validity.",
  expectedByV604Source: {
    tag: 1,
    journalBytes: 98,
    classicalSchemeSr25519: 0,
    commitmentAlgorithmByte: 1,
    commitmentHash: COMMIT,
    genesisHash: GENESIS,
  },
  proofs: rows,
  journalsUnique: new Set(rows.map((row) => row.journalHex)).size,
  trailersIdentical: new Set(rows.map((row) => row.trailerHex)).size === 1,
};
fs.mkdirSync(path.join(ROOT, "results"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "results", "proof-structure.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(`parsed ${rows.length} proofs; unique journals ${report.journalsUnique}; identical trailers ${report.trailersIdentical}`);
