import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export function sha256File(file) {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

export function walkFiles(root) {
  const out = [];
  if (!fs.existsSync(root)) return out;
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile()) out.push(full);
    }
  }
  return out.sort();
}

export function buildManifest({ dataDir, meta }) {
  const files = walkFiles(dataDir)
    .filter((file) => path.basename(file) !== "manifest.json")
    .map((file) => ({
      path: path.relative(dataDir, file).split(path.sep).join("/"),
      sha256: sha256File(file),
      bytes: fs.statSync(file).size,
    }));
  return {
    schema: 1,
    ...meta,
    fileCount: files.length,
    files,
  };
}

export function verifyManifest(manifest, dataDir) {
  const problems = [];
  if (!manifest || manifest.schema !== 1 || !Array.isArray(manifest.files)) {
    return ["manifest missing or schema is not 1"];
  }
  const seen = new Set();
  for (const entry of manifest.files) {
    if (seen.has(entry.path)) problems.push(`duplicate manifest path ${entry.path}`);
    seen.add(entry.path);
    const file = path.join(dataDir, entry.path);
    if (!fs.existsSync(file)) {
      problems.push(`missing ${entry.path}`);
      continue;
    }
    const digest = sha256File(file);
    if (digest !== entry.sha256) problems.push(`hash mismatch ${entry.path}`);
  }
  const actual = walkFiles(dataDir)
    .map((file) => path.relative(dataDir, file).split(path.sep).join("/"))
    .filter((rel) => rel !== "manifest.json");
  for (const rel of actual) {
    if (!seen.has(rel)) problems.push(`unlisted file ${rel}`);
  }
  return problems;
}
