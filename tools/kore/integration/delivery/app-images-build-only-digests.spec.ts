import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  cleanGitEnv,
  passingWorkflow,
  seedPassingRun,
  writeArtifact,
  writeStubs,
} from "./app-images-proof-support.js";

const script = fileURLToPath(new URL("./app-images-proof.sh", import.meta.url));
const koreSha = "a".repeat(40);
const olderFolder = "app-images-digests.older";

let dir: string;
let bin: string;
let tmp: string;
let remote: string;

function buildOnly(extra: Record<string, string> = {}) {
  const searchPath = `${bin}:${process.env["PATH"] ?? ""}`;
  return spawnSync("bash", [script, "build-only", koreSha], {
    encoding: "utf8",
    env: cleanGitEnv({
      PATH: searchPath,
      HOME: dir,
      STUB_DIR: dir,
      STUB_LOG: join(dir, "calls.log"),
      TMPDIR: tmp,
      KORE_PROOF_STATE: join(dir, "state"),
      KORE_PROOF_REMOTE: remote,
      ...extra,
    }),
  });
}

function digestFolders(): string[] {
  return readdirSync(tmp)
    .filter((name) => name.startsWith("app-images-digests."))
    .sort();
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "app-images-digests-"));
  bin = join(dir, "bin");
  tmp = join(dir, "tmp");
  remote = join(dir, "example-app-images.git");
  mkdirSync(bin);
  mkdirSync(tmp);
  mkdirSync(join(tmp, olderFolder));
  execFileSync("git", ["init", "--bare", "--quiet", "-b", "main", remote], {
    env: cleanGitEnv(),
  });
  writeStubs(bin);
  writeArtifact(dir);
  writeFileSync(join(dir, "visibility"), "true\n");
  writeFileSync(join(dir, "workflow"), passingWorkflow);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

test("removes its digest folder after a run that prints the digests, and leaves the older folder in TMPDIR", () => {
  seedPassingRun(remote, dir);
  const result = buildOnly();
  expect(result.status).toBe(0);
  expect(digestFolders()).toEqual([olderFolder]);
});

test("removes its digest folder after a run that fails while it reads the digests, and keeps the exit status 1", () => {
  seedPassingRun(remote, dir);
  const result = buildOnly({ CRANE_OUTPUT: "no digest" });
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/crane printed no sha256 digest/);
  expect(digestFolders()).toEqual([olderFolder]);
});

test("removes its digest folder when gh cannot download the artifact, and leaves the older folder in TMPDIR", () => {
  seedPassingRun(remote, dir);
  rmSync(join(dir, "artifact"), { recursive: true });
  const result = buildOnly();
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(
    /gh could not download the artifact oci-images/,
  );
  expect(digestFolders()).toEqual([olderFolder]);
});
