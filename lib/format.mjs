import fs from "node:fs";
import path from "node:path";

export const RAO = 1_000_000_000n;

export function raoToTao(rao) {
  const value = typeof rao === "bigint" ? rao : BigInt(rao);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / RAO;
  const frac = (abs % RAO).toString().padStart(9, "0").replace(/0+$/, "");
  const text = frac ? `${whole}.${frac}` : `${whole}`;
  return negative ? `-${text}` : text;
}

export function utcFromMs(ms) {
  return new Date(Number(ms)).toISOString().replace(".000Z", "Z").replace("T", " ");
}

export function csvEscape(value) {
  const text = value == null ? "" : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function writeCsv(file, header, rows) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const lines = [header.map(csvEscape).join(",")];
  for (const row of rows) lines.push(row.map(csvEscape).join(","));
  fs.writeFileSync(file, `${lines.join("\n")}\n`);
}

export function writeText(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}
