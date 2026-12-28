import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { findRoot } from "../../src/config/index.js";

export const JOB = "release";
export const BUILD = "build-secrets-api-image";
export const RELEASE_CHECK = "Refuse a release that already holds the lock file";
export const REGISTRY_CHECK =
  "Refuse a registry tag that names another digest, or gives no clear answer";
export const SCAN_CHECK = "Refuse an image file that the scan did not pass";
export const SCAN = "Scan the saved image files for secrets, before any upload";
export const READ_FIX = "rerun the failed jobs, not all jobs";
export const MISMATCH_FIX = "Release a new tag.";
export const PUSH = "Push each scanned image file with crane";
export const LOCK_WRITE = "Write the image lock, with one entry for each image";
export const ATTACH = "Attach the secrets-api lock to the release";
export const ATTACH_JOB = "attach-secrets-api-lock";
const TAG = "v1.2.3";
const NAMESPACE = "ghcr.io/corekraft/kore";

export async function releaseWorkflow(): Promise<string> {
  return readFile(
    join(await findRoot(), ".github/workflows/release.yaml"),
    "utf8",
  );
}

export function jobText(workflow: string, name: string): string {
  const header = `\n  ${name}:\n`;
  const start = workflow.indexOf(header);
  assert.ok(start >= 0, `the release workflow has a job named ${name}`);
  const body = workflow.slice(start + header.length);
  const next = body.search(/^  [a-z][a-z-]*:$/m);
  return next < 0 ? body : body.slice(0, next);
}

export function permissionsOf(job: string): string {
  return /\n {4}permissions:\n(?: {6}.*\n)+/.exec(job)?.[0] ?? "";
}

export function steps(job: string): string[] {
  return job.split(/\n(?= {6}- )/);
}

export function stepPosition(job: string, name: string): number {
  return steps(job).findIndex((step) =>
    step.startsWith(`      - name: ${name}\n`),
  );
}

export function stepOf(job: string, name: string): string {
  return steps(job)[stepPosition(job, name)] ?? "";
}

export function listedImages(job: string): string[] {
  const list = /\n {6}IMAGES: \|\n((?: {8}.*\n)+)/.exec(job)?.[1] ?? "";
  return [...list.matchAll(/"name": "([^"]+)"/g)].map((match) => match[1] ?? "");
}

const FAKE_MISE = `#!/usr/bin/env bash
if [ "$1" = exec ]; then shift; fi
if [ "$1" = -- ]; then shift; fi
exec "$@"
`;

const FAKE_GH = `#!/usr/bin/env bash
set -euo pipefail
case "$1 $2" in
  "release view")
    if [ -f "$FAKE_RELEASE/unreadable" ]; then
      echo "HTTP 404: Not Found" >&2
      exit 1
    fi
    if [ -f "$FAKE_RELEASE/assets" ]; then cat "$FAKE_RELEASE/assets"; fi
    ;;
  "release download")
    dir="\${@: -1}"
    mkdir -p "$dir"
    cp "$FAKE_RELEASE/published-lock.json" "$dir/secrets-api-image.lock.json"
    ;;
  "release upload")
    printf '%s\\n' "$4" >> "$FAKE_RELEASE/uploads.log"
    ;;
  *)
    echo "fake gh has no command named $1 $2" >&2
    exit 2
    ;;
esac
`;

const FAKE_CRANE = `#!/usr/bin/env bash
set -euo pipefail
key() { printf '%s' "$1" | tr '/:' '__'; }
if [ "$1" = digest ] && [ "$2" = --tarball ]; then
  printf 'sha256:%s\\n' "$(sha256sum "$3" | cut -d ' ' -f 1)"
  exit 0
fi
if [ "$1" = digest ]; then
  if [ -f "$FAKE_REGISTRY/unreadable" ]; then
    echo "UNAUTHORIZED: authentication required" >&2
    exit 1
  fi
  if [ -f "$FAKE_REGISTRY/$(key "$2")" ]; then
    cat "$FAKE_REGISTRY/$(key "$2")"
    exit 0
  fi
  if [ -f "$FAKE_REGISTRY/missing-binary" ]; then
    echo 'exec: "crane": executable file not found in $PATH' >&2
    exit 1
  fi
  if [ -f "$FAKE_REGISTRY/name-unknown" ]; then
    echo "NAME_UNKNOWN: repository name not known to registry" >&2
    exit 1
  fi
  echo "MANIFEST_UNKNOWN: manifest unknown" >&2
  exit 1
fi
if [ "$1" = push ]; then
  printf '%s\\n' "$2" >> "$FAKE_REGISTRY/pushes.log"
  recorded="$(sha256sum "$2" | cut -d ' ' -f 1)"
  if [ -f "$FAKE_REGISTRY/push-records-other-digest" ]; then
    recorded="$(printf '%064d' 0)"
  fi
  printf 'sha256:%s\\n' "$recorded" > "$FAKE_REGISTRY/$(key "$3")"
  exit 0
fi
echo "fake crane has no command named $1" >&2
exit 2
`;

export interface RerunWorld {
  base: string;
  bin: string;
  digest: string;
  registry: string;
  release: string;
  scan: string;
}

export async function rerunWorld(): Promise<RerunWorld> {
  const tmp = join(await findRoot(), ".kore/tmp");
  await mkdir(tmp, { recursive: true });
  const base = await mkdtemp(join(tmp, "secrets-api-image-"));
  const world = {
    base,
    bin: join(base, "bin"),
    registry: join(base, "registry"),
    release: join(base, "release"),
    scan: join(base, "image-scan"),
  };
  const image = "the scanned image file\n";
  const hex = createHash("sha256").update(image).digest("hex");
  await Promise.all(
    [world.bin, world.registry, world.release, world.scan].map((dir) =>
      mkdir(dir, { recursive: true }),
    ),
  );
  await writeFile(join(world.scan, "secrets-api.tar"), image);
  await writeFile(
    join(world.scan, "images.ndjson"),
    `${JSON.stringify({ name: "secrets-api", context: ".", dockerfile: "apps/secrets-api/Dockerfile" })}\n`,
  );
  await writeFile(join(world.scan, "scanned"), `secrets-api ${hex}\n`);
  await writeFile(join(world.bin, "mise"), FAKE_MISE, { mode: 0o755 });
  await writeFile(join(world.bin, "crane"), FAKE_CRANE, { mode: 0o755 });
  await writeFile(join(world.bin, "gh"), FAKE_GH, { mode: 0o755 });
  return { ...world, digest: `sha256:${hex}` };
}

export function tagKey(): string {
  return `${NAMESPACE}/secrets-api:${TAG}`.replace(/[/:]/g, "_");
}

export async function withWorld(
  use: (world: RerunWorld) => Promise<void>,
): Promise<void> {
  const world = await rerunWorld();
  try {
    await use(world);
  } finally {
    await rm(world.base, { recursive: true, force: true });
  }
}

export async function linesIn(path: string): Promise<number> {
  const text = await readFile(path, "utf8").catch(() => "");
  return text.split("\n").filter((line) => line !== "").length;
}

export function pushCount(world: RerunWorld): Promise<number> {
  return linesIn(join(world.registry, "pushes.log"));
}

export function uploadCount(world: RerunWorld): Promise<number> {
  return linesIn(join(world.release, "uploads.log"));
}

function runBody(step: string): string {
  const header = "        run: |\n";
  const start = step.indexOf(header);
  assert.ok(start >= 0, "the step has a run block");
  return step
    .slice(start + header.length)
    .split("\n")
    .map((line) => line.replace(/^ {10}/, ""))
    .join("\n");
}

export function runSteps(job: string, names: string[], world: RerunWorld) {
  const script = names
    .map((name) => {
      const step = stepOf(job, name);
      assert.notEqual(step, "", `the release job has the step ${name}`);
      return runBody(step);
    })
    .join("\n");
  return spawnSync("bash", ["-c", script], {
    cwd: world.base,
    encoding: "utf8",
    env: {
      FAKE_REGISTRY: world.registry,
      FAKE_RELEASE: world.release,
      IDENTITY: `https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/${TAG}`,
      IMAGE_NAMESPACE: NAMESPACE,
      PATH: `${world.bin}:${process.env["PATH"] ?? ""}`,
      RUNNER_TEMP: world.base,
      SCAN_DIR: world.scan,
      TAG,
    },
  });
}
