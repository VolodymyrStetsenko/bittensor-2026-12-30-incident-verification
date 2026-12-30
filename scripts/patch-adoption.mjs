#!/usr/bin/env node
/**
 * Rebuild the release-versus-deployment table from hashed GitHub snapshots
 * and the regenerated runtime-deployment report.
 *
 * Replay reads data/github. Live mode re-fetches the public GitHub URLs.
 * A missing release record, a hash mismatch, or a changed risc0-zkvm pin fails.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  RELEASE_TAGS,
  loadReleaseRecord,
  lockUrl,
  parseRisc0Zkvm,
  verifyGithubIndex,
} from "../lib/github-snapshot.mjs";
import { readMode } from "../lib/mode.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DATA_ROOT = process.env.DATA_DIR || path.join(ROOT, "data");
const RESULTS = process.env.RESULTS_DIR || path.join(ROOT, "results");
const EXPECT = JSON.parse(fs.readFileSync(path.join(ROOT, "expectations", "incident.json"), "utf8"));
const ADVISORY = EXPECT.source.advisoryPublishedAt;
const { mode, live } = readMode();

function fail(message) {
  throw new Error(message);
}

async function main() {
  if (!live) {
    const problems = verifyGithubIndex(DATA_ROOT);
    if (problems.length) fail(problems.join("; "));
  }

  const runtimePath = path.join(RESULTS, "runtime-deployment.json");
  if (!fs.existsSync(runtimePath)) fail("results/runtime-deployment.json is missing; run scripts/runtime-deployment.mjs first");
  const runtime = JSON.parse(fs.readFileSync(runtimePath, "utf8"));
  const bySpec = new Map(runtime.deployments.map((row) => [row.spec, row]));

  const releases = [];
  for (const tag of RELEASE_TAGS) {
    const record = await loadReleaseRecord(DATA_ROOT, tag, live);
    const spec = Number(tag.slice(1));
    const commitFromRef = record.ref.object?.sha;
    const commit = record.release.target_commitish;
    if (record.release.tag_name !== tag) fail(`${tag} release tag_name is ${record.release.tag_name}`);
    if (record.release.draft) fail(`${tag} release is marked draft`);
    if (!record.release.published_at) fail(`${tag} release is missing published_at`);
    if (commitFromRef && commitFromRef !== commit) {
      fail(`${tag} tag ref ${commitFromRef} != release target ${commit}`);
    }
    const zkvm = parseRisc0Zkvm(record.lockText);
    if (zkvm.version !== EXPECT.source.risc0Zkvm) {
      fail(`${tag} Cargo.lock pins risc0-zkvm ${zkvm.version}, expected ${EXPECT.source.risc0Zkvm}`);
    }
    const deployed = bySpec.get(spec);
    releases.push({
      tag,
      spec,
      publishedAt: record.release.published_at,
      commit,
      risc0Zkvm: zkvm.version,
      lockfileLine: zkvm.versionLine,
      lockfileUrl: `https://github.com/RaoFoundation/subtensor/blob/${commit}/Cargo.lock#L${zkvm.versionLine}`,
      cargoLockUrl: lockUrl(commit),
      releaseUrl: record.release.html_url,
      publishedAfterAdvisory: record.release.published_at > ADVISORY,
      firstBlock: deployed ? deployed.firstBlock : null,
      firstBlockTimeUtc: deployed ? deployed.timeUtc : null,
      firstBlockHash: deployed ? deployed.hash : null,
    });
  }

  const after = releases.filter((row) => row.publishedAfterAdvisory).map((row) => row.tag);
  const expectedAfter = EXPECT.runtimeDeployment.releasesAfterAdvisory;
  if (JSON.stringify(after) !== JSON.stringify(expectedAfter)) {
    fail(`releases after advisory ${after.join(",")} != pinned ${expectedAfter.join(",")}`);
  }

  const report = {
    advisoryPublishedAt: ADVISORY,
    fixedVersion: EXPECT.source.advisoryFixed,
    mode,
    releases,
  };
  fs.mkdirSync(RESULTS, { recursive: true });
  fs.writeFileSync(path.join(RESULTS, "patch-adoption.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`checked ${releases.length} releases; ${after.length} published after the advisory timestamp`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
