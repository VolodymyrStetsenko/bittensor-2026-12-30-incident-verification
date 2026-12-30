#!/usr/bin/env node
/** Write data/github/releases/index.json from the cached GitHub snapshots. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sha256File } from "../lib/manifest.mjs";
import { RELEASE_TAGS, lockUrl, refUrl, releaseUrl } from "../lib/github-snapshot.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dataRoot = path.join(root, "data");
const files = [];

function add(rel, url) {
  const file = path.join(dataRoot, rel);
  files.push({
    path: rel,
    url,
    sha256: sha256File(file),
    bytes: fs.statSync(file).size,
  });
}

for (const tag of RELEASE_TAGS) {
  const releaseRel = `github/releases/release-${tag}.json`;
  const release = JSON.parse(fs.readFileSync(path.join(dataRoot, releaseRel), "utf8"));
  const commit = release.target_commitish;
  add(releaseRel, releaseUrl(tag));
  add(`github/tags/ref-${tag}.json`, refUrl(tag));
  add(`github/releases/Cargo.lock.${tag}`, lockUrl(commit));
}

const index = {
  schema: 1,
  repository: "RaoFoundation/subtensor",
  note: "Each row records the public URL used to obtain the snapshot and the SHA-256 of the stored file.",
  files,
};
const out = path.join(dataRoot, "github", "releases", "index.json");
fs.writeFileSync(out, `${JSON.stringify(index, null, 2)}\n`);
console.log(`wrote ${out} (${files.length} files)`);
