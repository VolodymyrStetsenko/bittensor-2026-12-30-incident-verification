/** Exact integer money helpers. All chain amounts stay in bigint base units. */

export function parseUnits(value) {
  if (typeof value === "bigint") return value;
  const text = String(value).replace(/,/g, "").trim();
  if (!/^-?\d+$/.test(text)) {
    throw new Error(`not an integer amount: ${value}`);
  }
  return BigInt(text);
}

export function formatUnits(value, decimals) {
  const amount = parseUnits(value);
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const frac = (abs % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  const text = frac ? `${whole}.${frac}` : `${whole}`;
  return negative ? `-${text}` : text;
}

export function sumUnits(values) {
  return values.reduce((acc, value) => acc + parseUnits(value), 0n);
}
