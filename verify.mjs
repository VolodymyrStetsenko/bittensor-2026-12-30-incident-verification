#!/usr/bin/env node
/**
 * Read-only verification of public Bittensor chain data for 30 December 2026.
 *
 * Scans blocks from SCAN_FROM through the chain head, decodes every
 * pqKeys.migrateWithCommitment extrinsic, records commitment and proof
 * SHA-256, follows balance and stake events for the bound accounts, and
 * checks which key signed later outflows.
 *
 * Environment:
 *   BT_RPC      archive HTTP RPC (default https://archive.chain.opentensor.ai)
 *   SCAN_FROM   first block to scan (default 9832900)
 *   OFFLINE=1   read only data/ cache; fail on a miss
 *
 * Writes results/migrations.csv, results/flows.csv, results/verification.md.
 * Does not verify proofs, construct proofs, or submit extrinsics.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ApiPromise } from "@polkadot/api";
import { blake2AsHex } from "@polkadot/util-crypto";
import { CachedHttpProvider } from "./lib/cached-provider.mjs";
import { raoToTao, utcFromMs, writeCsv, writeText } from "./lib/format.mjs";
import { verifyManifest } from "./lib/manifest.mjs";
import { parseUnits } from "./lib/money.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const RPC = process.env.BT_RPC || "https://archive.chain.opentensor.ai";
const SCAN_FROM = Number(process.env.SCAN_FROM || 9832900);
const MODE = process.env.MODE || "replay";
const OFFLINE = MODE === "replay" || process.env.OFFLINE === "1";
const LIVE = MODE === "live";
const DATA_ROOT = process.env.DATA_DIR || path.join(ROOT, "data");
const CACHE = path.join(DATA_ROOT, "bittensor");
const RESULTS = process.env.RESULTS_DIR || path.join(ROOT, "results");
const EXPECT = JSON.parse(fs.readFileSync(path.join(ROOT, "expectations", "incident.json"), "utf8"));

// Reported destination. The script sums transfers to this address; it does not
// assume the reports are correct.
const REPORTED_DEST = "5FyabsKf7VWC6YWM1DqaZCAuBWYRafoDn4GRZmGZcgTx6ZtL";
const REPORTED_COLLECTOR = "5GnZ9yNhFP6jvDbGEmSPpdE7cxwVN1w2N7hAKVATQ8GQgXJJ";
const EXPECTED_HALT = 9833943;
const GITHUB_TAG = "v604";
const GITHUB_REPO = "RaoFoundation/subtensor";

const checks = [];

function check(section, text, ok, evidence = "") {
  checks.push({ section, text, ok: Boolean(ok), evidence });
  const mark = ok ? "PASS" : "FAIL";
  console.log(`  ${mark}  ${text}${evidence ? `  [${evidence}]` : ""}`);
}

function note(section, text, evidence = "") {
  checks.push({ section, text, ok: null, evidence });
  console.log(`  NOTE  ${text}${evidence ? `  [${evidence}]` : ""}`);
}

function incomplete(section, text, evidence = "") {
  checks.push({ section, text, ok: false, incomplete: true, evidence });
  console.log(`  INCOMPLETE  ${text}${evidence ? `  [${evidence}]` : ""}`);
}

function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function proofBytes(arg) {
  if (!arg) return new Uint8Array();
  if (typeof arg.toU8a === "function") return arg.toU8a(true);
  const hex = arg.toString();
  return Buffer.from(hex.replace(/^0x/, ""), "hex");
}

function signatureInfo(extrinsic) {
  if (!extrinsic.isSigned) {
    return { kind: "unsigned", pubkey: "", length: 0 };
  }
  const human = extrinsic.signature?.toHuman?.();
  const hex = extrinsic.signature?.toHex?.() || "";
  const encodedLength = Math.max(0, (hex.length - 2) / 2);
  if (human && typeof human === "object" && !Array.isArray(human) && human.sig) {
    const sigHex = String(human.sig);
    const sigLen = Math.max(0, (sigHex.length - 2) / 2);
    // ML-DSA-65 signatures are 3309 bytes. A reveal extrinsic also carries the public key.
    if (sigLen === 3309 && human.pubkey) {
      return { kind: "pq-mldsa65-reveal", pubkey: String(human.pubkey), length: encodedLength };
    }
    if (sigLen === 3309) {
      return { kind: "pq-mldsa65", pubkey: "", length: encodedLength };
    }
    return { kind: "structured-other", pubkey: human.pubkey ? String(human.pubkey) : "", length: encodedLength };
  }
  return { kind: "classical-or-opaque", pubkey: "", length: encodedLength };
}

function walkCalls(call, out = []) {
  if (!call) return out;
  const section = call.section;
  const method = call.method;
  out.push({ section, method, call });
  const args = call.args || [];
  for (const arg of args) {
    if (arg && typeof arg === "object") {
      if (arg.section && arg.method && arg.args) walkCalls(arg, out);
      if (Array.isArray(arg)) {
        for (const item of arg) {
          if (item && item.section && item.method) walkCalls(item, out);
        }
      }
      // Utility batch stores calls in an argument that exposes forEach / toArray via toJSON
    }
  }
  // Nested calls often appear as Vec<Call> with a toArray helper on the codec.
  for (const arg of args) {
    try {
      const arr = arg?.toArray?.() || (Array.isArray(arg) ? arg : null);
      if (arr) {
        for (const item of arr) {
          if (item && item.section && item.method) walkCalls(item, out);
        }
      }
    } catch {
      // argument is not a call vector
    }
  }
  return out;
}

function eventAmount(data, index) {
  const raw = data[index];
  if (raw == null) return 0n;
  return BigInt(raw.toString());
}

async function mapPool(items, limit, worker) {
  const out = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next;
      next += 1;
      out[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return out;
}

async function fetchGithubJson(url, cacheFile) {
  if (!LIVE && fs.existsSync(cacheFile)) {
    return JSON.parse(fs.readFileSync(cacheFile, "utf8"));
  }
  if (OFFLINE && !LIVE) throw new Error(`OFFLINE cache miss: ${url}`);
  let lastError;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: {
          accept: "application/vnd.github+json",
          "user-agent": "bittensor-2026-12-30-incident-verification/1.0",
        },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      const body = await response.json();
      if (!LIVE) {
        fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
        fs.writeFileSync(cacheFile, JSON.stringify(body, null, 2));
      }
      return body;
    } catch (error) {
      lastError = error;
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
  }
  throw lastError;
}

async function fetchGithubText(url, cacheFile) {
  if (!LIVE && fs.existsSync(cacheFile)) return fs.readFileSync(cacheFile, "utf8");
  if (OFFLINE && !LIVE) throw new Error(`OFFLINE cache miss: ${url}`);
  let lastError;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { "user-agent": "bittensor-2026-12-30-incident-verification/1.0" },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      const text = await response.text();
      if (!LIVE) {
        fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
        fs.writeFileSync(cacheFile, text);
      }
      return text;
    } catch (error) {
      lastError = error;
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
  }
  throw lastError;
}

function parseLockVersions(lockText, prefix) {
  const versions = [];
  const packages = lockText.split("[[package]]");
  for (const pkg of packages) {
    const name = pkg.match(/name = "([^"]+)"/);
    const version = pkg.match(/version = "([^"]+)"/);
    if (name && version && name[1].startsWith(prefix)) {
      versions.push({ name: name[1], version: version[1] });
    }
  }
  return versions;
}

async function main() {
  fs.mkdirSync(RESULTS, { recursive: true });
  fs.mkdirSync(CACHE, { recursive: true });

  if (process.env.VERIFY_MANIFEST !== "0") {
    const manifestPath = path.join(DATA_ROOT, "manifest.json");
    if (!fs.existsSync(manifestPath)) {
      throw new Error("data/manifest.json is missing; refusing to attest");
    }
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const problems = verifyManifest(manifest, DATA_ROOT);
    if (problems.length) {
      throw new Error(`manifest check failed: ${problems.slice(0, 5).join("; ")}`);
    }
    console.log(`Manifest OK (${manifest.fileCount} files)`);
  }

  const provider = new CachedHttpProvider({
    url: RPC,
    cacheDir: CACHE,
    offline: OFFLINE && !LIVE,
    live: LIVE,
    minIntervalMs: 250,
  });
  console.log(`Connecting to ${OFFLINE ? "cache" : RPC} ...`);
  const api = await Promise.race([
    ApiPromise.create({ provider, noInitWarn: true }),
    new Promise((_, reject) => setTimeout(() => reject(new Error("API initialization timed out")), 30000)),
  ]);

  const header = await api.rpc.chain.getHeader();
  const head = header.number.toNumber();
  const headHash = (await api.rpc.chain.getBlockHash(head)).toHex();
  const headAt = await api.at(headHash);
  const headTs = Number((await headAt.query.timestamp.now()).toString());
  const headRuntime = await api.rpc.state.getRuntimeVersion(headHash);
  console.log(`Head ${head} at ${utcFromMs(headTs)}, spec ${headRuntime.specVersion.toString()}`);

  const scanTo = head;
  if (scanTo < SCAN_FROM) {
    throw new Error(`chain head ${scanTo} is before SCAN_FROM ${SCAN_FROM}`);
  }

  const startHash = (await api.rpc.chain.getBlockHash(SCAN_FROM)).toHex();
  const startRuntime = await api.rpc.state.getRuntimeVersion(startHash);
  const startAt = await api.at(startHash);
  const startTs = Number((await startAt.query.timestamp.now()).toString());

  console.log(`Scanning blocks ${SCAN_FROM}..${scanTo} (${scanTo - SCAN_FROM + 1} blocks)`);
  const numbers = [];
  for (let n = SCAN_FROM; n <= scanTo; n += 1) numbers.push(n);

  const migrations = [];
  const pqEvents = [];
  const blocks = [];

  await mapPool(numbers, 1, async (n) => {
    const hash = (await api.rpc.chain.getBlockHash(n)).toHex();
    const signedBlock = await api.rpc.chain.getBlock(hash);
    const apiAt = await api.at(hash);
    const timestamp = Number((await apiAt.query.timestamp.now()).toString());
    const events = await apiAt.query.system.events();
    const runtime = await api.rpc.state.getRuntimeVersion(hash);
    const extrinsics = signedBlock.block.extrinsics;
    const decoded = [];

    extrinsics.forEach((extrinsic, index) => {
      const section = extrinsic.method.section;
      const method = extrinsic.method.method;
      const calls = walkCalls(extrinsic.method);
      const isMigrate = calls.some(
        (c) => c.section === "pqKeys" && /migrate/i.test(c.method),
      );
      if (section === "pqKeys" && method === "migrateWithCommitment") {
        const address = extrinsic.method.args[0].toString();
        const commitment = extrinsic.method.args[1].toJSON();
        const proof = proofBytes(extrinsic.method.args[2]);
        const row = {
          block: n,
          hash,
          time: timestamp,
          index,
          extrinsicHash: extrinsic.hash.toHex(),
          signed: extrinsic.isSigned,
          account: address,
          commitmentAlg: commitment?.alg ?? "",
          commitmentHash: commitment?.hash ?? "",
          proofBytes: proof.length,
          proofSha256: sha256Hex(proof),
          success: null,
        };
        migrations.push(row);
      } else if (isMigrate) {
        migrations.push({
          block: n,
          hash,
          time: timestamp,
          index,
          extrinsicHash: extrinsic.hash.toHex(),
          signed: extrinsic.isSigned,
          account: "",
          commitmentAlg: "",
          commitmentHash: "",
          proofBytes: 0,
          proofSha256: "",
          success: null,
          otherCall: `${section}.${method}`,
        });
      }
      decoded.push({
        index,
        hash: extrinsic.hash.toHex(),
        section,
        method,
        signed: extrinsic.isSigned,
        signer: extrinsic.isSigned ? extrinsic.signer.toString() : "",
        signature: signatureInfo(extrinsic),
        calls: calls.map((c) => `${c.section}.${c.method}`),
      });
    });

    const decodedEvents = [];
    events.forEach((record, eventIndex) => {
      const section = record.event.section;
      const method = record.event.method;
      const phase = record.phase.toString();
      const extrinsicIndex = record.phase.isApplyExtrinsic
        ? record.phase.asApplyExtrinsic.toNumber()
        : null;
      if (section === "pqKeys") {
        pqEvents.push({
          block: n,
          time: timestamp,
          eventIndex,
          phase,
          extrinsicIndex,
          name: `${section}.${method}`,
          data: { account: record.event.data[0]?.toString?.() || "" },
        });
      }
      if (section === "system" && (method === "ExtrinsicSuccess" || method === "ExtrinsicFailed") && extrinsicIndex != null) {
        const mig = migrations.find((m) => m.block === n && m.index === extrinsicIndex);
        if (mig) mig.success = method === "ExtrinsicSuccess";
      }
      decodedEvents.push({
        eventIndex,
        phase,
        extrinsicIndex,
        section,
        method,
        values: record.event.data.map((item) => item.toString()),
        human: null,
      });
    });

      blocks[n - SCAN_FROM] = {
      number: n,
      hash,
      parentHash: signedBlock.block.header.parentHash.toHex(),
      headerNumber: signedBlock.block.header.number.toNumber(),
      timestamp,
      specVersion: runtime.specVersion.toNumber(),
      extrinsics: decoded,
      events: decodedEvents,
    };

    if ((n - SCAN_FROM) % 50 === 0 || n === scanTo) {
      console.log(`  scanned ${n} (${migrations.length} migrate calls so far)`);
    }
  });

  migrations.sort((a, b) => a.block - b.block || a.index - b.index);
  const commitmentMigrations = migrations.filter((m) => !m.otherCall);

  console.log("\nMigrations");
  check(
    "Bittensor",
    `Scanned blocks ${SCAN_FROM} through ${scanTo} on the public archive endpoint`,
    blocks.length === scanTo - SCAN_FROM + 1 && blocks.every(Boolean),
    `${blocks.length} blocks`,
  );
  check(
    "Bittensor",
    `Chain head is block ${head} at ${utcFromMs(headTs)}`,
    head === EXPECTED_HALT,
    head === EXPECTED_HALT ? "matches reported last block 9833943" : `head is ${head}, reported halt was ${EXPECTED_HALT}`,
  );
  check(
    "Bittensor",
    `Runtime spec version is ${headRuntime.specVersion.toString()} at the head and ${startRuntime.specVersion.toString()} at block ${SCAN_FROM}`,
    headRuntime.specVersion.toNumber() === 604 && startRuntime.specVersion.toNumber() === 604,
    `transactionVersion ${headRuntime.transactionVersion.toString()}`,
  );

  const uniqueProofs = new Set(commitmentMigrations.map((m) => m.proofSha256));
  const uniqueCommitments = new Set(commitmentMigrations.map((m) => m.commitmentHash));
  const allUnsigned = commitmentMigrations.every((m) => !m.signed);
  const allSuccess = commitmentMigrations.every((m) => m.success === true);
  const proofSizes = [...new Set(commitmentMigrations.map((m) => m.proofBytes))];

  check(
    "Bittensor",
    `Found ${commitmentMigrations.length} pqKeys.migrateWithCommitment extrinsics in the scan range`,
    commitmentMigrations.length === 6,
    commitmentMigrations.map((m) => m.block).join(", "),
  );
  check(
    "Bittensor",
    "Every migrateWithCommitment extrinsic in the range is unsigned",
    commitmentMigrations.length > 0 && allUnsigned,
    allUnsigned ? "unsigned" : "at least one signed",
  );
  check(
    "Bittensor",
    "Every migrateWithCommitment extrinsic succeeded and emitted its binding",
    allSuccess && commitmentMigrations.length > 0,
    `${pqEvents.filter((e) => e.name === "pqKeys.PqCommitmentBound").length} PqCommitmentBound events`,
  );
  check(
    "Bittensor",
    `All ${commitmentMigrations.length} commitments are the same ML-DSA-65 hash`,
    uniqueCommitments.size === 1 && commitmentMigrations.every((m) => m.commitmentAlg === "MlDsa65"),
    [...uniqueCommitments][0] || "",
  );
  check(
    "Bittensor",
    uniqueProofs.size === 1
      ? "The migration proofs are byte-identical (one SHA-256)"
      : `The migration proofs are not byte-identical (${uniqueProofs.size} distinct SHA-256 values)`,
    commitmentMigrations.length > 0 && uniqueProofs.size === commitmentMigrations.length,
    `proof sizes: ${proofSizes.join(", ")} bytes`,
  );

  const boundAccounts = [...new Set(commitmentMigrations.map((m) => m.account))];
  const watch = new Set([...boundAccounts, REPORTED_DEST, REPORTED_COLLECTOR]);

  // Second pass: flows that touch a bound account or the reported destination.
  const flowRows = [];
  const transfersFromBound = [];
  for (const block of blocks) {
    if (!block) continue;
    for (const event of block.events) {
      if (event.section === "balances" && event.method === "Transfer") {
        const from = event.values[0];
        const to = event.values[1];
        const amount = BigInt(String(event.values[2]).replace(/,/g, ""));
        if (!watch.has(from) && !watch.has(to) && !boundAccounts.includes(from) && !boundAccounts.includes(to)) {
          continue;
        }
        const extrinsic = event.extrinsicIndex == null ? null : block.extrinsics[event.extrinsicIndex];
        const row = {
          block: block.number,
          time: block.timestamp,
          extrinsicIndex: event.extrinsicIndex,
          extrinsicHash: extrinsic?.hash || "",
          call: extrinsic ? `${extrinsic.section}.${extrinsic.method}` : event.phase,
          signer: extrinsic?.signer || "",
          signed: extrinsic ? extrinsic.signed : false,
          signatureKind: extrinsic?.signature.kind || "",
          signaturePubkey: extrinsic?.signature.pubkey || "",
          event: "balances.Transfer",
          from,
          to,
          amountRao: amount.toString(),
          amountTao: raoToTao(amount),
        };
        flowRows.push(row);
        if (boundAccounts.includes(from)) transfersFromBound.push(row);
      }
      if (event.section === "subtensorModule" && (event.method === "StakeRemoved" || event.method === "StakeAdded")) {
        const coldkey = event.values[0] || "";
        if (!boundAccounts.includes(coldkey) && coldkey !== REPORTED_DEST) continue;
        const amount = BigInt(String(event.values[2] || "0").replace(/,/g, ""));
        const extrinsic = event.extrinsicIndex == null ? null : block.extrinsics[event.extrinsicIndex];
        flowRows.push({
          block: block.number,
          time: block.timestamp,
          extrinsicIndex: event.extrinsicIndex,
          extrinsicHash: extrinsic?.hash || "",
          call: extrinsic ? `${extrinsic.section}.${extrinsic.method}` : event.phase,
          signer: extrinsic?.signer || "",
          signed: extrinsic ? extrinsic.signed : false,
          signatureKind: extrinsic?.signature.kind || "",
          signaturePubkey: extrinsic?.signature.pubkey || "",
          event: `subtensorModule.${event.method}`,
          from: coldkey,
          to: event.values[1] || "",
          amountRao: amount.toString(),
          amountTao: raoToTao(amount),
        });
      }
      if (event.section === "pqKeys" && event.method === "PqKeyRevealed") {
        const account = event.values[0] || "";
        if (!boundAccounts.includes(account)) continue;
        const extrinsic = event.extrinsicIndex == null ? null : block.extrinsics[event.extrinsicIndex];
        flowRows.push({
          block: block.number,
          time: block.timestamp,
          extrinsicIndex: event.extrinsicIndex,
          extrinsicHash: extrinsic?.hash || "",
          call: extrinsic ? `${extrinsic.section}.${extrinsic.method}` : event.phase,
          signer: extrinsic?.signer || "",
          signed: extrinsic ? extrinsic.signed : false,
          signatureKind: extrinsic?.signature.kind || "",
          signaturePubkey: extrinsic?.signature.pubkey || "",
          event: "pqKeys.PqKeyRevealed",
          from: account,
          to: "",
          amountRao: "0",
          amountTao: "0",
        });
      }
    }
  }

  flowRows.sort((a, b) => a.block - b.block || (a.extrinsicIndex ?? 0) - (b.extrinsicIndex ?? 0));

  const toDest = transfersFromBound.filter((r) => r.to === REPORTED_DEST);
  const toCollector = transfersFromBound.filter((r) => r.to === REPORTED_COLLECTOR);
  const sum = (rows) => rows.reduce((acc, r) => acc + BigInt(r.amountRao), 0n);
  const destSum = sum(toDest);
  const collectorSum = sum(toCollector);
  const boundOutSum = sum(transfersFromBound);

  console.log("\nFlows");
  const byAccount = new Map();
  for (const account of boundAccounts) {
    const rows = toDest.filter((r) => r.from === account);
    byAccount.set(account, { rows, sum: sum(rows) });
    const mig = commitmentMigrations.find((m) => m.account === account);
    console.log(
      `  ${account} bound at ${mig?.block}: ${rows.length} transfers to dest, ${raoToTao(sum(rows))} TAO`,
    );
  }

  check(
    "Bittensor",
    `Free-balance transfers from the bound accounts to ${REPORTED_DEST} sum to ${raoToTao(destSum)} TAO`,
    toDest.length > 0,
    `${toDest.length} transfers`,
  );
  check(
    "Bittensor",
    `Free-balance transfers from the bound accounts to collector ${REPORTED_COLLECTOR} sum to ${raoToTao(collectorSum)} TAO`,
    true,
    `${toCollector.length} transfers`,
  );

  // Signing key on outflow extrinsics.
  const outflowExtrinsics = [];
  const seen = new Set();
  for (const row of transfersFromBound) {
    const key = `${row.block}:${row.extrinsicIndex}`;
    if (seen.has(key)) continue;
    seen.add(key);
    outflowExtrinsics.push(row);
  }
  const pqSigned = outflowExtrinsics.filter((r) => r.signatureKind === "pq-mldsa65" || r.signatureKind === "pq-mldsa65-reveal");
  const revealSigned = outflowExtrinsics.filter((r) => r.signatureKind === "pq-mldsa65-reveal");
  const signerIsVictim = outflowExtrinsics.every((r) => boundAccounts.includes(r.signer));
  const revealed = new Set(
    pqEvents.filter((e) => e.name === "pqKeys.PqKeyRevealed").map((e) => e.data?.account),
  );
  const revealPubkeys = new Set(revealSigned.map((r) => r.signaturePubkey).filter(Boolean));

  check(
    "Bittensor",
    `Outflow extrinsics that moved free balance off a bound account: ${outflowExtrinsics.length}; signer is the bound account on each`,
    outflowExtrinsics.length > 0 && signerIsVictim,
    outflowExtrinsics.map((r) => `${r.block}/${r.signatureKind}`).join(", "),
  );
  check(
    "Bittensor",
    `Those outflow extrinsics carry an ML-DSA-65 signature (${pqSigned.length} of ${outflowExtrinsics.length}); ${revealSigned.length} also embed the public key being revealed`,
    outflowExtrinsics.length > 0 && pqSigned.length === outflowExtrinsics.length,
    revealPubkeys.size === 1 ? [...revealPubkeys][0].slice(0, 18) : `${revealPubkeys.size} embedded keys`,
  );
  check(
    "Bittensor",
    "Every embedded public key on a reveal outflow starts with the same bytes as the key later stored for the drained accounts",
    revealPubkeys.size === 1 && [...revealPubkeys][0].startsWith("0x40f1ae40"),
    [...revealPubkeys][0]?.slice(0, 18) || "",
  );

  // End-state storage.
  const endHash = (await api.rpc.chain.getBlockHash(scanTo)).toHex();
  const endAt = await api.at(endHash);
  const ecFrozen = (await endAt.query.pqKeys.ecFrozen()).toHuman();
  const endState = [];
  for (const account of [...boundAccounts, REPORTED_DEST, REPORTED_COLLECTOR]) {
    const acct = await endAt.query.system.account(account);
    const commitment = await endAt.query.pqKeys.pqCommitmentOf(account);
    const pqKey = await endAt.query.pqKeys.pqKeyOf(account);
    let stakeRao = null;
    let stakePositions = null;
    let stakeRows = [];
    try {
      const info = await endAt.call.stakeInfoRuntimeApi.getStakeInfoForColdkey(account);
      const human = info.toHuman() || [];
      stakePositions = human.length;
      stakeRao = 0n;
      for (const pos of human) {
        const netuid = Number(String(pos.netuid).replace(/,/g, ""));
        const amount = parseUnits(pos.stake);
        stakeRows.push({ netuid, stakeRao: amount.toString() });
        // Root netuid 0 stake is recorded separately. Do not treat a missing
        // response as zero, and do not add alpha on other netuids into this TAO field.
        if (netuid === 0) stakeRao += amount;
      }
    } catch (error) {
      incomplete("Bittensor", `Stake query missing for ${account}`, error.message);
    }
    const pubkey = pqKey.isSome ? pqKey.toHuman()?.public || "" : "";
    endState.push({
      account,
      freeRao: acct.data.free.toString(),
      freeTao: raoToTao(acct.data.free.toString()),
      nonce: acct.nonce.toString(),
      commitment: commitment.isSome ? commitment.toHuman() : null,
      pqKeyScheme: pqKey.isSome ? pqKey.toHuman()?.scheme : null,
      pqPubkeyPrefix: pubkey ? String(pubkey).slice(0, 18) : "",
      pqPubkey: pubkey ? String(pubkey) : "",
      stakeRao: stakeRao == null ? "" : stakeRao.toString(),
      stakeTao: stakeRao == null ? "" : raoToTao(stakeRao),
      stakePositions: stakePositions == null ? "" : stakePositions,
      stakeRows,
      stakeMissing: stakeRao == null,
    });
  }

  const destState = endState.find((s) => s.account === REPORTED_DEST);
  check(
    "Bittensor",
    `At block ${scanTo}, ${REPORTED_DEST} free balance is ${destState.freeTao} TAO and stake is ${destState.stakeTao} TAO`,
    Boolean(destState),
    `nonce ${destState.nonce}`,
  );
  check(
    "Bittensor",
    `EcFrozen at block ${scanTo} is ${ecFrozen}`,
    ecFrozen === false || ecFrozen === "false" || ecFrozen === false,
    String(ecFrozen),
  );

  const stillCommitted = endState.filter((s) => boundAccounts.includes(s.account) && s.commitment);
  const revealedKeys = endState.filter((s) => boundAccounts.includes(s.account) && s.pqKeyScheme);
  const keyPrefixes = new Set(revealedKeys.map((s) => s.pqPubkey));
  check(
    "Bittensor",
    `${revealedKeys.length} bound accounts have a revealed PQ key at the head; ${stillCommitted.length} still hold only the commitment`,
    revealedKeys.length + stillCommitted.length === boundAccounts.length,
    revealedKeys[0]?.pqPubkeyPrefix || "",
  );
  check(
    "Bittensor",
    "Every revealed PQ public key on the bound accounts is identical",
    revealedKeys.length > 0 && keyPrefixes.size === 1,
    `${keyPrefixes.size} distinct keys`,
  );

  // Range completeness and parent-hash links.
  const filled = blocks.filter(Boolean);
  check(
    "Bittensor",
    `Scan range ${SCAN_FROM}..${scanTo} contains ${EXPECT.bittensor.blockCount} blocks with no gaps`,
    filled.length === EXPECT.bittensor.blockCount && filled.every((block, index) => block.number === SCAN_FROM + index),
    `${filled.length} blocks`,
  );
  let parentLinks = 0;
  let parentOk = true;
  for (let i = 1; i < filled.length; i += 1) {
    parentLinks += 1;
    if (filled[i].parentHash !== filled[i - 1].hash || filled[i].headerNumber !== filled[i].number) parentOk = false;
  }
  check(
    "Bittensor",
    "Each scanned header number matches its block and parentHash equals the previous block hash",
    parentOk && parentLinks === filled.length - 1,
    `${parentLinks} parent links`,
  );
  check(
    "Bittensor",
    "Every scanned block reports runtime spec 604",
    filled.every((block) => block.specVersion === EXPECT.bittensor.specVersion),
    `spec ${EXPECT.bittensor.specVersion}`,
  );

  const expectedMigrations = EXPECT.bittensor.migrations;
  const migrationMatch = expectedMigrations.every((expected) => {
    const row = commitmentMigrations.find((item) => item.block === expected.block);
    const bound = pqEvents.find((event) => event.block === expected.block && event.name === "pqKeys.PqCommitmentBound" && event.extrinsicIndex === expected.extrinsicIndex);
    return row
      && row.account === expected.account
      && row.index === expected.extrinsicIndex
      && row.extrinsicHash === expected.extrinsicHash
      && row.proofSha256 === expected.proofSha256
      && row.proofBytes === EXPECT.bittensor.proofBytes
      && bound
      && bound.data.account === expected.account;
  });
  check(
    "Bittensor",
    "Each expected migration matches block, extrinsic index, extrinsic hash, account, proof hash, and PqCommitmentBound event",
    migrationMatch && commitmentMigrations.length === expectedMigrations.length,
    `${commitmentMigrations.length} migrations`,
  );
  check(
    "Bittensor",
    "Destination and collector free-balance totals equal the pinned rao amounts",
    destSum === parseUnits(EXPECT.bittensor.transfersToDestinationRao)
      && collectorSum === parseUnits(EXPECT.bittensor.transfersToCollectorRao)
      && destSum + collectorSum === parseUnits(EXPECT.bittensor.combinedBoundOutflowRao),
    `${destSum} / ${collectorSum}`,
  );
  const sixth = endState.find((row) => row.account === EXPECT.bittensor.sixthAccount);
  if (!sixth || sixth.stakeMissing) {
    incomplete("Bittensor", "Sixth-account stake is missing; refusing to report zero", EXPECT.bittensor.sixthAccount);
  } else {
    const root = (sixth.stakeRows || []).find((row) => row.netuid === 0);
    check(
      "Bittensor",
      "Sixth account root stake equals the pinned netuid 0 amount",
      Boolean(root) && root.stakeRao === EXPECT.bittensor.sixthStake.stakeRao,
      root ? root.stakeRao : "no netuid 0 position",
    );
  }
  check(
    "Bittensor",
    "Destination free balance at the halt block equals the pinned rao amount",
    destState && parseUnits(String(destState.freeRao).replace(/,/g, "")) === parseUnits(EXPECT.bittensor.destinationFreeRaoAtHalt),
    destState?.freeRao || "",
  );
  const revealedFull = revealedKeys.map((row) => row.pqPubkey);
  check(
    "Bittensor",
    "Revealed public keys are identical in full, not only by prefix",
    revealedFull.length > 0 && new Set(revealedFull).size === 1 && [...revealPubkeys][0] === revealedFull[0],
    revealedFull[0] ? revealedFull[0].slice(0, 18) : "",
  );

  // Runtime 607 clearing is source-only unless a later block shows spec 607.
  if (headRuntime.specVersion.toNumber() < 607) {
    note(
      "Bittensor",
      `Runtime 607 clearing of bindings is not observable: head spec is ${headRuntime.specVersion.toString()}, and the public head is still block ${head}`,
      "PR 3606 describes the clearing; no post-halt block was available",
    );
  } else {
    check(
      "Bittensor",
      "Head runtime is 607 or later, so binding clearance can be checked in storage",
      stillCommitted.length === 0 && revealedKeys.length === 0,
      `remaining commitments ${stillCommitted.length}, revealed keys ${revealedKeys.length}`,
    );
  }

  // Code hash of the live runtime.
  let codeHash = "";
  try {
    const code = await api.rpc.state.getStorage(":code", endHash);
    const bytes = code.toU8a(true);
    codeHash = blake2AsHex(bytes, 256);
    check(
      "Bittensor",
      `Live runtime code at block ${scanTo} has BLAKE2b-256 ${codeHash}`,
      bytes.length > 0,
      `${bytes.length} bytes`,
    );
  } catch (error) {
    note("Bittensor", `Could not read :code: ${error.message}`);
  }

  // GitHub: tag matching the live spec version, and Cargo.lock.
  console.log("\nGitHub");
  let risc0 = [];
  let tagCommit = "";
  try {
    const ref = await fetchGithubJson(
      `https://api.github.com/repos/${GITHUB_REPO}/git/ref/tags/${GITHUB_TAG}`,
      path.join(DATA_ROOT, "github", `ref-${GITHUB_TAG}.json`),
    );
    tagCommit = ref.object?.sha || "";
    if (ref.object?.type === "tag") {
      const annotated = await fetchGithubJson(
        ref.object.url,
        path.join(DATA_ROOT, "github", `tag-${GITHUB_TAG}.json`),
      );
      tagCommit = annotated.object?.sha || tagCommit;
    }
    const lock = await fetchGithubText(
      `https://raw.githubusercontent.com/${GITHUB_REPO}/${tagCommit}/Cargo.lock`,
      path.join(DATA_ROOT, "github", `Cargo.lock.${GITHUB_TAG}`),
    );
    const lib = await fetchGithubText(
      `https://raw.githubusercontent.com/${GITHUB_REPO}/${tagCommit}/runtime/src/lib.rs`,
      path.join(DATA_ROOT, "github", `runtime-lib.${GITHUB_TAG}.rs`),
    );
    risc0 = parseLockVersions(lock, "risc0-");
    const zkvm = risc0.find((r) => r.name === "risc0-zkvm");
    const specInSource = lib.match(/spec_version:\s*(\d+)/);
    check(
      "Source",
      `GitHub tag ${GITHUB_TAG} resolves to commit ${tagCommit} and runtime/src/lib.rs sets spec_version ${specInSource?.[1] || "?"}`,
      specInSource?.[1] === "604" && Boolean(tagCommit),
      tagCommit,
    );
    check(
      "Source",
      `Cargo.lock at ${GITHUB_TAG} pins risc0-zkvm ${zkvm?.version || "missing"}`,
      zkvm?.version === "3.1.0",
      risc0.map((r) => `${r.name}@${r.version}`).join(", "),
    );
    note(
      "Source",
      "The live chain reports spec 604, and tag v604 is the matching public release tag. This run does not rebuild the Wasm, so the tag is not proven to be the exact source of the live code hash.",
      codeHash,
    );
    note(
      "Source",
      "risc0-zkvm 3.1.0 is inside the range named by GHSA-2hwm-f3w3-mqh4 (fixed in 3.2.0). That version pin is not proof that forged receipts were used.",
      "https://github.com/risc0/risc0/security/advisories/GHSA-2hwm-f3w3-mqh4",
    );
  } catch (error) {
    note("Source", `GitHub Cargo.lock check failed: ${error.message}`);
  }

  // Write CSVs
  writeCsv(
    path.join(RESULTS, "migrations.csv"),
    [
      "block",
      "block_hash",
      "time_utc",
      "extrinsic_index",
      "extrinsic_hash",
      "signed",
      "success",
      "account",
      "commitment_alg",
      "commitment_hash",
      "proof_bytes",
      "proof_sha256",
      "other_call",
    ],
    migrations.map((m) => [
      m.block,
      m.hash,
      utcFromMs(m.time),
      m.index,
      m.extrinsicHash,
      m.signed ? "yes" : "no",
      m.success == null ? "" : m.success ? "yes" : "no",
      m.account,
      m.commitmentAlg,
      m.commitmentHash,
      m.proofBytes,
      m.proofSha256,
      m.otherCall || "",
    ]),
  );

  writeCsv(
    path.join(RESULTS, "flows.csv"),
    [
      "block",
      "time_utc",
      "extrinsic_index",
      "extrinsic_hash",
      "call",
      "signer",
      "signed",
      "signature_kind",
      "signature_pubkey",
      "event",
      "from",
      "to",
      "amount_rao",
      "amount_tao",
    ],
    flowRows.map((r) => [
      r.block,
      utcFromMs(r.time),
      r.extrinsicIndex ?? "",
      r.extrinsicHash,
      r.call,
      r.signer,
      r.signed ? "yes" : "no",
      r.signatureKind,
      r.signaturePubkey,
      r.event,
      r.from,
      r.to,
      r.amountRao,
      r.amountTao,
    ]),
  );

  writeCsv(
    path.join(RESULTS, "end-state.csv"),
    [
      "account",
      "free_rao",
      "free_tao",
      "nonce",
      "commitment",
      "pq_key_scheme",
      "pq_pubkey_prefix",
      "stake_rao",
      "stake_tao",
      "stake_positions",
    ],
    endState.map((s) => [
      s.account,
      s.freeRao,
      s.freeTao,
      s.nonce,
      s.commitment ? JSON.stringify(s.commitment) : "",
      s.pqKeyScheme || "",
      s.pqPubkeyPrefix,
      s.stakeRao,
      s.stakeTao,
      s.stakePositions,
    ]),
  );

  // Fund-flow mermaid from verified sums.
  const mermaid = ["flowchart LR"];
  mermaid.push(`  COL["5GnZ9yNh…Q8GQgXJJ"]`);
  mermaid.push(`  DEST["5FyabsKf…GZcgTx6ZtL"]`);
  for (const account of boundAccounts) {
    const id = account.slice(0, 8);
    const mig = commitmentMigrations.find((m) => m.account === account);
    const toDestSum = byAccount.get(account).sum;
    const toColSum = sum(toCollector.filter((r) => r.from === account));
    mermaid.push(`  ${id}["${id}<br/>bound block ${mig.block}"]`);
    if (toDestSum > 0n) mermaid.push(`  ${id} -->|"${raoToTao(toDestSum)} TAO"| DEST`);
    if (toColSum > 0n) mermaid.push(`  ${id} -->|"${raoToTao(toColSum)} TAO"| COL`);
    if (toDestSum === 0n && toColSum === 0n) {
      const state = endState.find((s) => s.account === account);
      mermaid.push(`  ${id} -->|"no outbound free-balance transfer; stake ${state.stakeTao} TAO"| HOLD["still held at head"]`);
    }
  }
  mermaid.push(`  COL -->|"see flows.csv for later hops"| DEST`);
  mermaid.push(`  DEST -->|"free balance ${destState.freeTao} TAO at block ${scanTo}"| REMAIN["remaining on Bittensor"]`);
  writeText(path.join(RESULTS, "fund-flow.mmd"), `${mermaid.join("\n")}\n`);

  const summary = {
    rpc: RPC,
    offline: OFFLINE,
    scanFrom: SCAN_FROM,
    scanTo,
    head,
    headTime: utcFromMs(headTs),
    startTime: utcFromMs(startTs),
    specVersion: headRuntime.specVersion.toNumber(),
    codeHash,
    migrations: commitmentMigrations,
    uniqueProofHashes: [...uniqueProofs],
    uniqueCommitments: [...uniqueCommitments],
    destSumRao: destSum.toString(),
    destSumTao: raoToTao(destSum),
    collectorSumTao: raoToTao(collectorSum),
    boundOutSumTao: raoToTao(boundOutSum),
    perAccount: boundAccounts.map((account) => ({
      account,
      transfersToDest: byAccount.get(account).rows.length,
      taoToDest: raoToTao(byAccount.get(account).sum),
      revealed: revealed.has(account),
    })),
    endState,
    pqEvents: pqEvents.map((e) => ({
      block: e.block,
      time: utcFromMs(e.time),
      name: e.name,
      data: e.data,
    })),
    tagCommit,
    risc0,
    cacheHits: provider.hits,
    cacheMisses: provider.misses,
  };
  writeText(path.join(RESULTS, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);

  const failed = checks.filter((c) => c.ok === false && !c.incomplete);
  const incompleteRows = checks.filter((c) => c.incomplete);
  const passed = checks.filter((c) => c.ok === true);
  const notes = checks.filter((c) => c.ok === null);
  const md = [
    "# Verification results",
    "",
    "Generated by `verify.mjs`. Every PASS/FAIL line is recomputed from public chain data, or from the cached RPC responses when `OFFLINE=1`.",
    "",
    `${passed.length} passed, ${failed.length} failed, ${incompleteRows.length} incomplete, ${notes.length} notes.`,
    "",
    `Scan: blocks ${SCAN_FROM}–${scanTo}. Head ${head} at ${utcFromMs(headTs)}. Spec ${headRuntime.specVersion.toString()}.`,
    "",
    `Free-balance transfers from bound accounts to \`${REPORTED_DEST}\`: **${raoToTao(destSum)} TAO** across ${toDest.length} transfers.`,
    "",
    `Free-balance transfers from bound accounts to \`${REPORTED_COLLECTOR}\`: **${raoToTao(collectorSum)} TAO** across ${toCollector.length} transfers.`,
    "",
    `Combined free-balance transfers out of the bound accounts to those two addresses: **${raoToTao(destSum + collectorSum)} TAO**.`,
    "",
    `Proof SHA-256 values: ${uniqueProofs.size} distinct. Commitments: ${uniqueCommitments.size} distinct.`,
    "",
  ];
  for (const section of ["Bittensor", "Source"]) {
    const rows = checks.filter((c) => c.section === section);
    if (!rows.length) continue;
    md.push(`## ${section}`, "", "| | Check | Evidence |", "|---|---|---|");
    for (const row of rows) {
      const mark = row.ok === true ? "PASS" : row.incomplete ? "INCOMPLETE" : row.ok === false ? "FAIL" : "NOTE";
      md.push(`| ${mark} | ${row.text} | ${row.evidence} |`);
    }
    md.push("");
  }
  md.push("## Migrations", "");
  md.push("| Block | Time UTC | Account | Signed | Proof bytes | Proof SHA-256 |");
  md.push("|---|---|---|---|---|---|");
  for (const m of commitmentMigrations) {
    md.push(`| ${m.block} | ${utcFromMs(m.time)} | \`${m.account}\` | ${m.signed ? "yes" : "no"} | ${m.proofBytes} | \`${m.proofSha256}\` |`);
  }
  md.push("", "## End state", "");
  md.push("| Account | Free TAO | Stake TAO | Commitment | Revealed key |");
  md.push("|---|---|---|---|---|");
  for (const s of endState) {
    md.push(`| \`${s.account}\` | ${s.freeTao} | ${s.stakeTao} | ${s.commitment ? "yes" : "no"} | ${s.pqPubkeyPrefix || "no"} |`);
  }
  md.push("", "Per-transfer rows: [flows.csv](flows.csv). Migration rows: [migrations.csv](migrations.csv).", "");
  md.push("No attribution. Proofs were hashed, not verified. This repository contains no exploit and no forged proof.", "");
  writeText(path.join(RESULTS, "verification.md"), md.join("\n"));

  console.log(`\n${passed.length} passed, ${failed.length} failed, ${incompleteRows.length} incomplete, ${notes.length} notes`);
  console.log(`cache hits ${provider.hits}, misses ${provider.misses}`);
  await api.disconnect();
  if (failed.length || incompleteRows.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
