import test from "node:test";
import assert from "node:assert/strict";
import { formatUnits, parseUnits, sumUnits } from "../lib/money.mjs";

// These tests prove that TAO, wTAO and wei totals are integer arithmetic.
// A float parser would not round-trip the pinned 18-decimal ETH purchase.

test("rao amounts survive a format and parse round trip", () => {
  const rao = parseUnits("229156580807043");
  assert.equal(formatUnits(rao, 9), "229156.580807043");
  assert.equal(parseUnits(formatUnits(rao, 9).replace(".", "")), rao);
});

test("wei purchase total is not representable as a JavaScript number", () => {
  const wei = parseUnits("5910264187026003134022");
  assert.equal(formatUnits(wei, 18), "5910.264187026003134022");
  assert.notEqual(BigInt(Number(wei)), wei);
});

test("comma-formatted RPC integers parse exactly", () => {
  assert.equal(parseUnits("20,370,586,848,301"), 20370586848301n);
});

test("sumUnits rejects a decimal string", () => {
  assert.throws(() => sumUnits(["1.5"]), /not an integer/);
});

test("missing stake text is not coerced to zero", () => {
  assert.throws(() => parseUnits(""), /not an integer/);
});
