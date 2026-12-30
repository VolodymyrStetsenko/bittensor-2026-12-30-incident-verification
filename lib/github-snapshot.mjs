import fs from "node:fs";
import path from "node:path";
import { sha256File } from "./manifest.mjs";

export const GITHUB_REPO = "RaoFoundation/subtensor";
export const RELEASE_TAGS = ["v502", "v506", "v507", "v508", "v509", "v600", "v601", "v602", "v603", "v604"];

export function githubPaths(dataRoot) {
  return {
    index: path.join(dataRoot, "github", "releases", "index.json"),
    release: (tag) => path.join(dataRoot, "github", "releases", `release-${tag}.json`),
    lock: (tag) => path.join(dataRoot, "github", "releases", `Cargo.lock.${tag}`),
    ref: (tag) => path.join(dataRoot, "github", "tags", `ref-${tag}.json`),
  };
}

export function releaseUrl(tag) {
  return `https://api.github.com/repos/${GITHUB_REPO}/releases/tags/${tag}`;
}

export function refUrl(tag) {
  return `https://api.github.com/repos/${GITHUB_REPO}/git/ref/tags/${tag}`;
}

export function lockUrl(commit) {
  return `https://raw.githubusercontent.com/${GITHUB_REPO}/${commit}/Cargo.lock`;
}

export function readGithubIndex(dataRoot) {
  const file = githubPaths(dataRoot).index;
  if (!fs.existsSync(file)) {
    throw new Error(`GitHub snapshot index missing: ${file}`);
  }
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

export function verifyGithubIndex(dataRoot) {
  const index = readGithubIndex(dataRoot);
  const problems = [];
  if (index.schema !== 1 || !Array.isArray(index.files)) {
    return ["GitHub snapshot index missing or schema is not 1"];
  }
  const seen = new Set();
  for (const entry of index.files) {
    if (!entry.path || !entry.url || !entry.sha256) {
      problems.push(`incomplete GitHub index row ${JSON.stringify(entry)}`);
      continue;
    }
    if (seen.has(entry.path)) problems.push(`duplicate GitHub index path ${entry.path}`);
    seen.add(entry.path);
    const file = path.join(dataRoot, entry.path);
    if (!fs.existsSync(file)) {
      problems.push(`missing GitHub snapshot ${entry.path}`);
      continue;
    }
    const digest = sha256File(file);
    if (digest !== entry.sha256) problems.push(`GitHub snapshot hash mismatch ${entry.path}`);
  }
  for (const tag of RELEASE_TAGS) {
    for (const rel of [
      `github/releases/release-${tag}.json`,
      `github/releases/Cargo.lock.${tag}`,
      `github/tags/ref-${tag}.json`,
    ]) {
      if (!seen.has(rel)) problems.push(`GitHub index missing ${rel}`);
    }
  }
  return problems;
}

export function parseRisc0Zkvm(lockText) {
  const lines = lockText.split(/\n/);
  for (let i = 0; i < lines.length - 1; i += 1) {
    if (lines[i].trim() === 'name = "risc0-zkvm"') {
      const version = lines[i + 1].trim().match(/^version = "([^"]+)"$/);
      if (!version) {
        throw new Error("risc0-zkvm package is missing a version line");
      }
      return { version: version[1], nameLine: i + 1, versionLine: i + 2 };
    }
  }
  throw new Error("Cargo.lock does not contain risc0-zkvm");
}

async function fetchText(url, accept) {
  let lastError;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: {
          accept: accept || "*/*",
          "user-agent": "bittensor-2026-12-30-incident-verification/1.0",
        },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      return await response.text();
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
  throw lastError;
}

export async function loadReleaseRecord(dataRoot, tag, live) {
  const paths = githubPaths(dataRoot);
  if (!live) {
    const releaseFile = paths.release(tag);
    const lockFile = paths.lock(tag);
    const refFile = paths.ref(tag);
    if (!fs.existsSync(releaseFile)) throw new Error(`removed release record ${tag}`);
    if (!fs.existsSync(lockFile)) throw new Error(`removed Cargo.lock snapshot ${tag}`);
    if (!fs.existsSync(refFile)) throw new Error(`removed tag ref snapshot ${tag}`);
    return {
      tag,
      release: JSON.parse(fs.readFileSync(releaseFile, "utf8")),
      lockText: fs.readFileSync(lockFile, "utf8"),
      ref: JSON.parse(fs.readFileSync(refFile, "utf8")),
      source: "snapshot",
    };
  }
  const release = JSON.parse(await fetchText(releaseUrl(tag), "application/vnd.github+json"));
  const ref = JSON.parse(await fetchText(refUrl(tag), "application/vnd.github+json"));
  const commit = ref.object?.type === "commit" ? ref.object.sha : release.target_commitish;
  const lockText = await fetchText(lockUrl(commit));
  return { tag, release, lockText, ref, source: "live" };
}
