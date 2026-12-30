#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { verifyManifest } from "../lib/manifest.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dataDir = path.join(root, "data");
const manifest = JSON.parse(fs.readFileSync(path.join(dataDir, "manifest.json"), "utf8"));
const problems = verifyManifest(manifest, dataDir);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`manifest ok: ${manifest.fileCount} files`);
