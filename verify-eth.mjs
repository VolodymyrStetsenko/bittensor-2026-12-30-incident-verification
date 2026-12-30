#!/usr/bin/env node
/**
 * Read-only Ethereum checks for 0xBace839997FeAa8BDB0E2cA9485D8D4cFbFc913A
 * on 30 December 2026. Uses a public JSON-RPC endpoint. No Etherscan API key.
 *
 * Environment:
 *   ETH_RPC   default https://ethereum.publicnode.com
 *   OFFLINE=1 read only data/ethereum cache
 *
 * Writes results/eth_flows.csv and results/eth-verification.md.
 * Base and Robinhood Chain are out of scope for this script.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CachedHttpProvider } from "./lib/cached-provider.mjs";
import { utcFromMs, writeCsv, writeText } from "./lib/format.mjs";
import { verifyManifest } from "./lib/manifest.mjs";
import { parseUnits } from "./lib/money.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const RPC = process.env.ETH_RPC || "https://ethereum.publicnode.com";
const ETH_FALLBACKS = (process.env.ETH_RPC_FALLBACKS || "https://cloudflare-eth.com,https://eth.drpc.org")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const MODE = process.env.MODE || "replay";
const OFFLINE = MODE === "replay" || process.env.OFFLINE === "1";
const LIVE = MODE === "live";
const DATA_ROOT = process.env.DATA_DIR || path.join(ROOT, "data");
const CACHE = path.join(DATA_ROOT, "ethereum");
const RESULTS = process.env.RESULTS_DIR || path.join(ROOT, "results");
const EXPECT = JSON.parse(fs.readFileSync(path.join(ROOT, "expectations", "incident.json"), "utf8")).ethereum;

const SELLER = "0xbace839997feaa8bdb0e2ca9485d8d4cfbfc913a";
const WTAO = "0x77e06c9eccf2e797fd462a92b6d7642ef85b0a44";
const COW = "0x9008d19f58aabd9ed0d60971565aa8510560ab41";
const HOP_A = "0x1c566608eb90d524abeb06c5dc4f588ec1f38970";
const HOP_B = "0x0cbd98b201692c70594ffafe4bfb2dbc2612fa0b";
const TORNADO_FUNDED = "0x6a067eaed8d0d428b0eeac239c9c111100ea8580";
const TORNADO_100 = "0xa160cdab225685da1d56aa342ad8841c3b53f291";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const TRADE = "0xa07a543ab8a018198e99ca0184c93fe9050a79400a0a723441f84de1d972cc17";
const WITHDRAWAL = "0xe9e508bad6d4c3227e881ca19068f099da81b5164dd6d62b2eaf1e8bc6c34931";
const ZERO = "0x0000000000000000000000000000000000000000";

const checks = [];
function check(text, ok, evidence = "") {
  checks.push({ text, ok: Boolean(ok), evidence });
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${text}${evidence ? `  [${evidence}]` : ""}`);
}
function note(text, evidence = "") {
  checks.push({ text, ok: null, evidence });
  console.log(`  NOTE  ${text}${evidence ? `  [${evidence}]` : ""}`);
}
function incomplete(text, evidence = "") {
  checks.push({ text, ok: false, incomplete: true, evidence });
  console.log(`  INCOMPLETE  ${text}${evidence ? `  [${evidence}]` : ""}`);
}
function logId(log) {
  return `${log.blockHash}:${log.transactionHash}:${log.logIndex}`;
}
function assertUnique(logs, label) {
  const ids = logs.map(logId);
  const unique = new Set(ids);
  check(`${label}: ${logs.length} logs have unique blockHash+txHash+logIndex`, unique.size === ids.length && ids.every(Boolean), `${unique.size} unique`);
}

function topicAddress(address) {
  return `0x${address.toLowerCase().replace(/^0x/, "").padStart(64, "0")}`;
}
function addrFromTopic(topic) {
  return `0x${topic.slice(26)}`;
}
function hexToBig(hex) {
  return BigInt(hex);
}
function formatUnits(value, decimals) {
  const base = 10n ** BigInt(decimals);
  const whole = value / base;
  const frac = (value % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}
function formatEth(wei) {
  return formatUnits(wei, 18);
}

async function blockByNumber(rpc, n) {
  return rpc.send("eth_getBlockByNumber", [`0x${n.toString(16)}`, false]);
}

async function findBlockAtOrAfter(rpc, targetSec, head) {
  let lo = 1;
  let hi = head;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const block = await blockByNumber(rpc, mid);
    const ts = Number(hexToBig(block.timestamp));
    if (ts < targetSec) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

async function getLogs(rpc, filter, from, to, step) {
  const logs = [];
  for (let start = from; start <= to; start += step) {
    const end = Math.min(start + step - 1, to);
    const chunk = await rpc.send("eth_getLogs", [{
      ...filter,
      fromBlock: `0x${start.toString(16)}`,
      toBlock: `0x${end.toString(16)}`,
    }]);
    logs.push(...chunk);
    process.stdout.write(`  logs ${start}-${end}: ${chunk.length}\n`);
  }
  return logs;
}

async function main() {
  fs.mkdirSync(RESULTS, { recursive: true });
  if (process.env.VERIFY_MANIFEST !== "0") {
    const manifestPath = path.join(DATA_ROOT, "manifest.json");
    if (!fs.existsSync(manifestPath)) throw new Error("data/manifest.json is missing; refusing to attest");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const problems = verifyManifest(manifest, DATA_ROOT);
    if (problems.length) throw new Error(`manifest check failed: ${problems.slice(0, 5).join("; ")}`);
  }

  const rpc = new CachedHttpProvider({
    url: RPC,
    fallbackUrls: LIVE ? [] : ETH_FALLBACKS,
    cacheDir: CACHE,
    offline: OFFLINE && !LIVE,
    live: LIVE,
    minIntervalMs: 120,
  });
  console.log(`Ethereum RPC ${OFFLINE ? "cache" : RPC}`);

  const head = Number(hexToBig(await rpc.send("eth_blockNumber", [])));
  // Window covering the reported Ethereum activity on 30 Dec 2026, with margin.
  const windowStart = Math.floor(Date.parse("2026-12-30T02:00:00Z") / 1000);
  const windowEnd = Math.floor(Date.parse("2026-12-30T12:00:00Z") / 1000);
  const fromBlock = await findBlockAtOrAfter(rpc, windowStart, head);
  const toBlock = Math.min(head, (await findBlockAtOrAfter(rpc, windowEnd, head)) - 1);
  const fromMeta = await blockByNumber(rpc, fromBlock);
  const toMeta = await blockByNumber(rpc, toBlock);
  console.log(`Window blocks ${fromBlock} (${utcFromMs(Number(hexToBig(fromMeta.timestamp)) * 1000)}) .. ${toBlock} (${utcFromMs(Number(hexToBig(toMeta.timestamp)) * 1000)})`);

  const symbol = await rpc.send("eth_call", [{ to: WTAO, data: "0x95d89b41" }, "latest"]);
  const decimalsHex = await rpc.send("eth_call", [{ to: WTAO, data: "0x313ce567" }, "latest"]);
  const decimals = Number(hexToBig(decimalsHex));
  check("wTAO contract symbol decodes as wTAO and decimals are 9", symbol.toLowerCase().includes("7754414f") && decimals === 9, `decimals ${decimals}`);

  const sellerTopic = topicAddress(SELLER);
  const incoming = await getLogs(rpc, { address: WTAO, topics: [TRANSFER, null, sellerTopic] }, fromBlock, toBlock, 400);
  const outgoing = await getLogs(rpc, { address: WTAO, topics: [TRANSFER, sellerTopic, null] }, fromBlock, toBlock, 400);

  const rows = [];
  const blockTimes = new Map();
  async function timeOf(blockHex) {
    if (!blockTimes.has(blockHex)) {
      const block = await rpc.send("eth_getBlockByNumber", [blockHex, false]);
      blockTimes.set(blockHex, Number(hexToBig(block.timestamp)));
    }
    return blockTimes.get(blockHex);
  }

  let mintedToSeller = 0n;
  let received = 0n;
  let sent = 0n;
  let sentToCow = 0n;
  for (const log of incoming) {
    const from = addrFromTopic(log.topics[1]);
    const to = addrFromTopic(log.topics[2]);
    const amount = hexToBig(log.data);
    received += amount;
    if (from === ZERO) mintedToSeller += amount;
    const ts = await timeOf(log.blockNumber);
    rows.push({
      chain: "ethereum",
      block: Number(hexToBig(log.blockNumber)),
      time: utcFromMs(ts * 1000),
      tx: log.transactionHash,
      kind: from === ZERO ? "wtao-mint" : "wtao-in",
      from,
      to,
      amount: formatUnits(amount, decimals),
      asset: "wTAO",
    });
  }
  for (const log of outgoing) {
    const from = addrFromTopic(log.topics[1]);
    const to = addrFromTopic(log.topics[2]);
    const amount = hexToBig(log.data);
    sent += amount;
    if (to === COW) sentToCow += amount;
    const ts = await timeOf(log.blockNumber);
    rows.push({
      chain: "ethereum",
      block: Number(hexToBig(log.blockNumber)),
      time: utcFromMs(ts * 1000),
      tx: log.transactionHash,
      kind: to === COW ? "wtao-to-cow" : "wtao-out",
      from,
      to,
      amount: formatUnits(amount, decimals),
      asset: "wTAO",
    });
  }

  check(
    `wTAO received by ${SELLER} in the window: ${formatUnits(received, decimals)}`,
    received > 0n,
    `${incoming.length} inbound transfers; minted directly ${formatUnits(mintedToSeller, decimals)}`,
  );
  check(
    `wTAO sent by ${SELLER} in the window: ${formatUnits(sent, decimals)}; of which ${formatUnits(sentToCow, decimals)} went to CoW settlement`,
    sent > 0n,
    `${outgoing.length} outbound transfers`,
  );

  // CoW trades where the seller is the owner.
  const trades = await getLogs(
    rpc,
    { address: COW, topics: [TRADE, sellerTopic] },
    fromBlock,
    toBlock,
    400,
  );
  let soldWtao = 0n;
  let boughtEth = 0n;
  const wtaoNoPrefix = WTAO.slice(2);
  for (const log of trades) {
    // data: sellToken, buyToken, sellAmount, buyAmount, feeAmount, orderUid offset
    const data = log.data.slice(2);
    const word = (i) => data.slice(i * 64, (i + 1) * 64);
    const sellToken = `0x${word(0).slice(24)}`;
    const buyToken = `0x${word(1).slice(24)}`;
    const sellAmount = hexToBig(`0x${word(2)}`);
    const buyAmount = hexToBig(`0x${word(3)}`);
    const feeAmount = hexToBig(`0x${word(4)}`);
    if (sellToken === WTAO) soldWtao += sellAmount;
    // Buy token ETH is represented as 0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE
    if (buyToken === "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee") boughtEth += buyAmount;
    const ts = await timeOf(log.blockNumber);
    rows.push({
      chain: "ethereum",
      block: Number(hexToBig(log.blockNumber)),
      time: utcFromMs(ts * 1000),
      tx: log.transactionHash,
      kind: "cow-trade",
      from: sellToken,
      to: buyToken,
      amount: sellToken === WTAO ? formatUnits(sellAmount, decimals) : sellAmount.toString(),
      asset: `sell; buy ${buyToken === "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee" ? formatEth(buyAmount) + " ETH" : buyAmount.toString()}; fee ${feeAmount.toString()}`,
    });
  }
  assertUnique(incoming, "wTAO inbound");
  assertUnique(outgoing, "wTAO outbound");
  assertUnique(trades, "CoW trades");
  const pairOk = trades.every((log) => {
    const data = log.data.slice(2);
    const word = (i) => data.slice(i * 64, (i + 1) * 64);
    const sellToken = `0x${word(0).slice(24)}`;
    const buyToken = `0x${word(1).slice(24)}`;
    return sellToken === WTAO && buyToken === "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
  });
  check("Every CoW trade sells wTAO and buys ETH", trades.length > 0 && pairOk, `${trades.length} trades`);
  check(
    `CoW trade count and ETH bought equal the pinned values`,
    trades.length === EXPECT.cowTradeCount
      && soldWtao === parseUnits(EXPECT.wtaoSold)
      && boughtEth === parseUnits(EXPECT.cowEthBoughtWei),
    `${trades.length} trades, ${boughtEth} wei`,
  );
  check(
    "wTAO received and directly minted equal the pinned base-unit amounts",
    received === parseUnits(EXPECT.wtaoReceived) && mintedToSeller === parseUnits(EXPECT.wtaoMintedDirect),
    `${received} received, ${mintedToSeller} minted`,
  );

  // Native ETH balance now, and at the end of the window if the node keeps archive state.
  const balLatest = hexToBig(await rpc.send("eth_getBalance", [SELLER, "latest"]));
  check(
    `Seller ETH balance at the latest block is ${formatEth(balLatest)} ETH`,
    true,
    "latest",
  );
  for (const [label, address] of [["hop A", HOP_A], ["hop B", HOP_B]]) {
    try {
      const bal = hexToBig(await rpc.send("eth_getBalance", [address, "latest"]));
      const nonce = Number(hexToBig(await rpc.send("eth_getTransactionCount", [address, "latest"])));
      check(
        `${label} ${address} latest balance ${formatEth(bal)} ETH, nonce ${nonce}`,
        true,
        label,
      );
    } catch (error) {
      note(`Could not read ${label}: ${error.message}`);
    }
  }

  // ETH movements: public RPC has no address history. Try archive balance delta
  // across the window, and record native transfers only when a block scan is feasible.
  try {
    const before = hexToBig(await rpc.send("eth_getBalance", [SELLER, `0x${(fromBlock - 1).toString(16)}`]));
    const after = hexToBig(await rpc.send("eth_getBalance", [SELLER, `0x${toBlock.toString(16)}`]));
    check(
      `Seller ETH balance changed from ${formatEth(before)} to ${formatEth(after)} across the window`,
      true,
      `blocks ${fromBlock - 1} -> ${toBlock}`,
    );
  } catch (error) {
    note(`Archive eth_getBalance unavailable: ${error.message}`);
  }

  // Reported Tornado-funded wallet: look for 100 ETH pool withdrawals to it.
  try {
    const withdrawals = await getLogs(
      rpc,
      { address: TORNADO_100, topics: [WITHDRAWAL] },
      fromBlock,
      toBlock,
      400,
    );
    const hits = [];
    for (const log of withdrawals) {
      // Withdrawal(address to, bytes32 nullifierHash, address indexed relayer, uint256 fee)
      // `to` is not indexed; it is the first data word.
      const to = `0x${log.data.slice(26, 66)}`;
      if (to === TORNADO_FUNDED) hits.push(log);
    }
    let withdrawn = 0n;
    for (const log of hits) {
      const fee = hexToBig(`0x${log.data.slice(2 + 128, 2 + 192)}`);
      withdrawn += 100n * 10n ** 18n - fee;
      const ts = await timeOf(log.blockNumber);
      rows.push({
        chain: "ethereum",
        block: Number(hexToBig(log.blockNumber)),
        time: utcFromMs(ts * 1000),
        tx: log.transactionHash,
        kind: "tornado-100-withdrawal",
        from: TORNADO_100,
        to: TORNADO_FUNDED,
        amount: formatEth(100n * 10n ** 18n - fee),
        asset: "ETH",
      });
    }
    check(
      `Tornado Cash 100 ETH pool withdrawals to ${TORNADO_FUNDED} in the window: ${hits.length}, net ${formatEth(withdrawn)} ETH after fees`,
      true,
      hits.length ? `${hits.length} withdrawals` : "none found in this window",
    );
    note(
      "A Tornado Cash withdrawal, if present, does not identify the controller of 0xBace and is not treated as attribution.",
      TORNADO_FUNDED,
    );
  } catch (error) {
    note(`Tornado withdrawal check failed: ${error.message}`);
  }

  note(
    "Lookonchain's 19,049 TAO figure is reported as Base and Robinhood Chain activity. This script checks Ethereum only.",
    "not done: Base and Robinhood Chain",
  );
  // Snapshot seller ETH around the reported sale and the later hop transfers.
  try {
    const saleEnd = await findBlockAtOrAfter(rpc, Math.floor(Date.parse("2026-12-30T06:40:00Z") / 1000), head);
    const afterHops = await findBlockAtOrAfter(rpc, Math.floor(Date.parse("2026-12-30T07:10:00Z") / 1000), head);
    const balSale = hexToBig(await rpc.send("eth_getBalance", [SELLER, `0x${saleEnd.toString(16)}`]));
    const balAfter = hexToBig(await rpc.send("eth_getBalance", [SELLER, `0x${afterHops.toString(16)}`]));
    const hopA = hexToBig(await rpc.send("eth_getBalance", [HOP_A, `0x${afterHops.toString(16)}`]));
    const hopB = hexToBig(await rpc.send("eth_getBalance", [HOP_B, `0x${afterHops.toString(16)}`]));
    check(
      `Seller ETH balance at block ${saleEnd} (first block at or after 06:40 UTC) is ${formatEth(balSale)} ETH`,
      true,
      `after hops, block ${afterHops}: seller ${formatEth(balAfter)}; hop A ${formatEth(hopA)}; hop B ${formatEth(hopB)}`,
    );
    check(
      "Pinned seller and hop balances match the historical reads",
      saleEnd === EXPECT.sellerEthBlockAt0640
        && balSale === parseUnits(EXPECT.sellerEthWeiAt0640Block)
        && afterHops === EXPECT.hopBlock
        && hopA === parseUnits(EXPECT.hopAWei)
        && hopB === parseUnits(EXPECT.hopBWei),
      `sale block ${saleEnd}, hop block ${afterHops}`,
    );
  } catch (error) {
    incomplete(`Required historical ETH balance missing: ${error.message}`);
  }

  note(
    "USD prices are not recomputed. The CoW buy-amount sum is the Ethereum-side ETH proceeds of the wTAO sales; it is a separate figure from any later wallet balance.",
    `CoW ETH bought ${formatEth(boughtEth)}`,
  );

  rows.sort((a, b) => a.block - b.block || a.tx.localeCompare(b.tx));
  writeCsv(
    path.join(RESULTS, "eth_flows.csv"),
    ["chain", "block", "time_utc", "tx", "kind", "from", "to", "amount", "asset"],
    rows.map((r) => [r.chain, r.block, r.time, r.tx, r.kind, r.from, r.to, r.amount, r.asset]),
  );

  const failed = checks.filter((c) => c.ok === false && !c.incomplete);
  const incompleteRows = checks.filter((c) => c.incomplete);
  const passed = checks.filter((c) => c.ok === true);
  const notes = checks.filter((c) => c.ok === null);
  const md = [
    "# Ethereum verification results",
    "",
    "Generated by `verify-eth.mjs` from public Ethereum JSON-RPC. No Etherscan API.",
    "",
    `${passed.length} passed, ${failed.length} failed, ${incompleteRows.length} incomplete, ${notes.length} notes.`,
    "",
    `Window: blocks ${fromBlock}–${toBlock}.`,
    "",
    "| | Check | Evidence |",
    "|---|---|---|",
    ...checks.map((c) => `| ${c.ok === true ? "PASS" : c.incomplete ? "INCOMPLETE" : c.ok === false ? "FAIL" : "NOTE"} | ${c.text} | ${c.evidence} |`),
    "",
    "Rows: [eth_flows.csv](eth_flows.csv).",
    "",
    "No attribution. Base and Robinhood Chain were not checked by this script.",
    "",
  ];
  writeText(path.join(RESULTS, "eth-verification.md"), md.join("\n"));
  writeText(
    path.join(RESULTS, "eth-summary.json"),
    `${JSON.stringify({
      fromBlock,
      toBlock,
      received: formatUnits(received, decimals),
      mintedToSeller: formatUnits(mintedToSeller, decimals),
      sent: formatUnits(sent, decimals),
      sentToCow: formatUnits(sentToCow, decimals),
      trades: trades.length,
      soldWtao: formatUnits(soldWtao, decimals),
      boughtEth: formatEth(boughtEth),
      sellerLatestEth: formatEth(balLatest),
    }, null, 2)}\n`,
  );
  console.log(`\n${passed.length} passed, ${failed.length} failed`);
  if (failed.length || incompleteRows.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
  process.exit(1);
});
