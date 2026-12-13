import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "./node-test-shim.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const script = join(root, ".github/scripts/mirror-platform-images.sh");
const identity =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v1.2.3";

const fakeMise = `#!/usr/bin/env bash
set -euo pipefail
[ "$1" = "exec" ] && shift 2
tool="$1"; shift
sub="$1"; shift
case "$tool $sub" in
  "crane digest")
    ref="$1"
    case "$ref" in
      *@sha256:*)
        name="\${ref%@*}"; name="\${name##*/}"
        if [ "\${FAKE_UPSTREAM_DRIFT:-}" = "$name" ]; then echo "sha256:drifted"; else echo "\${ref##*@}"; fi ;;
      *:kore-link) exit 0 ;;
      *) cat "$FAKE_STORE/$(echo "$ref" | tr '/:' '__')" ;;
    esac ;;
  "crane copy")
    src="$1"; dst="$2"
    echo "\${src##*@}" > "$FAKE_STORE/$(echo "$dst" | tr '/:' '__')" ;;
  "cosign sign")
    [ "$1" = "--yes" ] && shift
    ref="$1"
    case "$ref" in *"/\${FAKE_FAIL_SIGN:-no-such-image}@"*) echo "fake sigstore refused $ref" >&2; exit 1 ;; esac
    case "$ref" in *"/\${FAKE_KILL_IMAGE_SCRIPT:-no-such-image}@"*) kill -9 "$(ps -o ppid= -p "$PPID" | tr -d ' ')" ;; esac
    if [ -n "\${FAKE_BARRIER:-}" ]; then
      touch "$FAKE_BARRIER/$(echo "$ref" | tr '/:@' '___')"
      for _ in $(seq 1 100); do
        [ "$(ls "$FAKE_BARRIER" | wc -l)" -ge "$FAKE_BARRIER_SIZE" ] && break
        sleep 0.05
      done
      [ "$(ls "$FAKE_BARRIER" | wc -l)" -ge "$FAKE_BARRIER_SIZE" ] || { echo "no other sign ran at the same time" >&2; exit 1; }
    fi ;;
  "cosign verify") ;;
  *) echo "fake mise: unexpected $tool $sub" >&2; exit 1 ;;
esac
`;

const withoutGit = (env) =>
  Object.fromEntries(
    Object.entries(env).filter(([name]) => !name.startsWith("GIT_")),
  );

const digestOf = (n) => `sha256:${String(n).padStart(64, "0")}`;

const setup = (names) => {
  const dir = mkdtempSync(join(tmpdir(), "mirror-"));
  const bin = join(dir, "bin");
  const store = join(dir, "store");
  mkdirSync(bin);
  mkdirSync(store);
  writeFileSync(join(bin, "mise"), fakeMise);
  chmodSync(join(bin, "mise"), 0o755);
  const provenance = (i) =>
    i % 2 === 0
      ? { signed: true, issuer: "https://issuer.example", identity: `id-${i}` }
      : { signed: false };
  const entry = (n, i) => ({
    image: `registry.example/up/${n}@${digestOf(i + 1)}`,
    name: n,
    catalogImage: n,
    evidence: { provenance: provenance(i) },
  });
  const [first, ...rest] = names;
  writeFileSync(
    join(dir, "seeds.yaml"),
    JSON.stringify({ seeds: [entry(first, 0)] }),
  );
  writeFileSync(
    join(dir, "approved.yaml"),
    JSON.stringify({ images: rest.map((n, i) => entry(n, i + 1)) }),
  );
  return { dir, store, bin };
};

const run = (ctx, extra = {}) => {
  const summary = join(ctx.dir, "summary.md");
  const lock = join(ctx.dir, "lock.json");
  const result = spawnSync("bash", [script], {
    encoding: "utf8",
    env: withoutGit({
      PATH: `${ctx.bin}:${process.env.PATH}`,
      HOME: ctx.dir,
      MIRROR: "ghcr.io/corekraft/kore/mirror",
      TAG: "v1.2.3",
      IDENTITY: identity,
      ISSUER: "https://token.actions.githubusercontent.com",
      SEEDS_CATALOG: join(ctx.dir, "seeds.yaml"),
      APPROVED_CATALOG: join(ctx.dir, "approved.yaml"),
      LOCK_FILE: lock,
      GITHUB_STEP_SUMMARY: summary,
      FAKE_STORE: ctx.store,
      ...extra,
    }),
  });
  return {
    ...result,
    lock: existsSync(lock) ? readFileSync(lock, "utf8") : undefined,
    summary: existsSync(summary) ? readFileSync(summary, "utf8") : "",
  };
};

const names = ["zeta", "alpha", "mid", "beta", "omega", "gamma"];

test("the lock from a parallel run is byte-identical to the lock from a sequential run and keeps the catalog order", () => {
  const ctx = setup(names);
  const sequential = run(ctx, { MIRROR_PARALLEL: "1" });
  const parallel = run(ctx, { MIRROR_PARALLEL: "6" });
  rmSync(ctx.dir, { recursive: true });
  assert.equal(sequential.status, 0, sequential.stderr);
  assert.equal(parallel.status, 0, parallel.stderr);
  assert.equal(parallel.lock, sequential.lock);
  const lock = JSON.parse(parallel.lock);
  assert.deepEqual(Object.keys(lock.entries), names);
  assert.equal(lock.version, 1);
  assert.deepEqual(lock.authorizedSigners, [identity]);
  assert.equal(
    lock.entries.mid.mirror,
    `ghcr.io/corekraft/kore/mirror/mid@${digestOf(3)}`,
  );
  assert.deepEqual(lock.entries.alpha.provenance, {
    result: "unsigned-upstream",
  });
  assert.equal(lock.entries.zeta.provenance.result, "verified");
});

test("images mirror at the same time, up to the parallel limit", () => {
  const ctx = setup(names);
  const barrier = join(ctx.dir, "barrier");
  mkdirSync(barrier);
  const result = run(ctx, {
    MIRROR_PARALLEL: "6",
    FAKE_BARRIER: barrier,
    FAKE_BARRIER_SIZE: "6",
  });
  rmSync(ctx.dir, { recursive: true });
  assert.equal(result.status, 0, result.stderr + result.stdout);
});

test("one failed image fails the job, names the image, and leaves no lock", () => {
  const ctx = setup(names);
  const result = run(ctx, { MIRROR_PARALLEL: "3", FAKE_FAIL_SIGN: "mid" });
  rmSync(ctx.dir, { recursive: true });
  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /::error::mirror failed for: mid /);
  assert.match(result.stdout, /::group::mirror mid/);
  assert.equal(result.lock, undefined);
});

test("a mirror that dies without naming its image still fails the job with the xargs status", () => {
  const ctx = setup(names);
  const result = run(ctx, { FAKE_KILL_IMAGE_SCRIPT: "mid" });
  rmSync(ctx.dir, { recursive: true });
  assert.notEqual(result.status, 0);
  assert.match(
    result.stdout,
    /::error::mirror failed for: an image that left no name \(xargs status \d+\)/,
  );
  assert.equal(result.lock, undefined);
});

test("an upstream digest that differs from the catalog fails the job and names the image", () => {
  const ctx = setup(names);
  const result = run(ctx, { FAKE_UPSTREAM_DRIFT: "beta" });
  rmSync(ctx.dir, { recursive: true });
  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /beta: upstream returned sha256:drifted/);
  assert.match(result.stdout, /::error::mirror failed for: beta /);
});

test("a repeated mirror name fails before any image is mirrored", () => {
  const ctx = setup(["same", "same"]);
  const result = run(ctx);
  rmSync(ctx.dir, { recursive: true });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /duplicate mirror name: same/);
});

test("the job summary shows the time of the whole step and of the slowest image", () => {
  const ctx = setup(names);
  const result = run(ctx, { MIRROR_PARALLEL: "2" });
  rmSync(ctx.dir, { recursive: true });
  assert.match(
    result.summary,
    /- 6 images, 2 in parallel, \d+s for the whole step/,
  );
  assert.match(result.summary, /- slowest image: \S+ \d+s/);
});

test("a parallel limit that is not a whole number is refused with the fix", () => {
  const ctx = setup(names);
  const result = run(ctx, { MIRROR_PARALLEL: "eight" });
  rmSync(ctx.dir, { recursive: true });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /MIRROR_PARALLEL is eight\. Set it to a whole/);
});
