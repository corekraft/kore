import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test } from "vitest";

const script = fileURLToPath(
  new URL("./app-images-verify.sh", import.meta.url),
);
const repo = "corekraft/example-app-images";
const registry = "ghcr.io";
const base = `${registry}/${repo}`;
const sha = "c".repeat(40);
const tag = `1.2.3_${"c".repeat(12)}`;
const identity =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@" +
  "a".repeat(40);
const digests = {
  web: `sha256:${"a".repeat(64)}`,
  api: `sha256:${"b".repeat(64)}`,
};

let dir: string;
let bin: string;
let log: string;

function stub(name: string, lines: string[]): void {
  const path = join(bin, name);
  writeFileSync(path, `${lines.join("\n")}\n`);
  chmodSync(path, 0o755);
}

const dockerStub = [
  "#!/usr/bin/env bash",
  'echo "docker $*" >> "$STUB_LOG"',
  'ref="$4"',
  'if grep -qxF "$ref" "$STUB_DIR/docker-broken"; then echo "ERROR: connection refused" >&2; exit 1; fi',
  'digest="$(awk -v r="$ref" \'$1 == r { print $2 }\' "$STUB_DIR/resolves")"',
  'if [[ -n "$digest" ]]; then echo "$digest"; exit 0; fi',
  'echo "ERROR: $ref: not found" >&2',
  "exit 1",
];

const cosignStub = [
  "#!/usr/bin/env bash",
  'echo "cosign $*" >> "$STUB_LOG"',
  'ref="${*: -1}"',
  'if grep -qxF "$ref" "$STUB_DIR/cosign-broken"; then echo "Error: connection reset" >&2; exit 1; fi',
  'if grep -qxF "$ref" "$STUB_DIR/signed"; then exit 0; fi',
  'echo "Error: no matching signatures:" >&2',
  "exit 1",
];

const miseStub = ["#!/usr/bin/env bash", "shift 2", 'exec "$@"'];

const ghStub = [
  "#!/usr/bin/env bash",
  'echo "gh $*" >> "$STUB_LOG"',
  'if [[ -e "$STUB_DIR/log-unreadable" && "$*" == *"/logs"* ]]; then echo "gh: unreadable" >&2; exit 1; fi',
  'case "$1 $2" in',
  '  "run view") echo "gh: run $3 is still in progress; its log is not available" >&2; exit 1 ;;',
  '  "api "*) case "$*" in *"/jobs/"*"/logs"*) cat "$STUB_DIR/sign.log" ;; *"/jobs"*) cat "$STUB_DIR/jobs.json" ;; *) exit 1 ;; esac ;;',
  "  *) exit 1 ;;",
  "esac",
];

function digestLine(name: string, digest: string): string {
  return `{"name":"${name}","ref":"${base}/${name}","digest":"${digest}","carriesPlan":false}`;
}

function setup(options: {
  resolves?: string[];
  signed?: string[];
  cosignBroken?: string[];
  pushed?: string[];
  logUnreadable?: boolean;
}): void {
  writeFileSync(
    join(dir, "jobs.json"),
    '{"jobs":[{"id":11,"name":"app-images / sign","status":"completed","conclusion":"failure"},{"id":12,"name":"verify","status":"in_progress","conclusion":null}]}\n',
  );
  writeFileSync(
    join(dir, "resolves"),
    `${(options.resolves ?? []).join("\n")}\n`,
  );
  writeFileSync(join(dir, "signed"), `${(options.signed ?? []).join("\n")}\n`);
  writeFileSync(
    join(dir, "cosign-broken"),
    `${(options.cosignBroken ?? []).join("\n")}\n`,
  );
  writeFileSync(
    join(dir, "sign.log"),
    (options.pushed ?? [])
      .map((line) => `app-images / build\t2026-12-07T00:00:00Z\t${line}\n`)
      .join(""),
  );
  if (options.logUnreadable) {
    writeFileSync(join(dir, "log-unreadable"), "");
  }
}

function verify(needs = "failure") {
  return spawnSync("bash", [script], {
    encoding: "utf8",
    env: {
      PATH: `${bin}:${process.env["PATH"] ?? ""}`,
      STUB_DIR: dir,
      STUB_LOG: log,
      NEEDS_RESULT: needs,
      REGISTRY: registry,
      REPO: repo,
      SHA: sha,
      IDENTITY: identity,
      RUN_ID: "7",
      GH_TOKEN: "not-a-real-token",
      APP: join(dir, "app"),
      PLATFORM: join(dir, "platform"),
    },
  });
}

function calls(): string[] {
  return readFileSync(log, "utf8").split("\n").filter(Boolean);
}

function resolvedBoth(): string[] {
  return [
    `${base}/web@${digests.web} ${digests.web}`,
    `${base}/api@${digests.api} ${digests.api}`,
  ];
}

function pushedBoth(): string[] {
  return [digestLine("web", digests.web), digestLine("api", digests.api)];
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "app-images-verify-"));
  bin = join(dir, "bin");
  mkdirSync(bin);
  mkdirSync(join(dir, "app"));
  mkdirSync(join(dir, "platform"));
  writeFileSync(join(dir, "app", "VERSION"), "1.2.3\n");
  writeFileSync(
    join(dir, "app", "images.json"),
    '[{"name":"web"},{"name":"api"}]\n',
  );
  log = join(dir, "calls.log");
  stub("docker", dockerStub);
  writeFileSync(join(dir, "docker-broken"), "");
  stub("cosign", cosignStub);
  stub("mise", miseStub);
  stub("gh", ghStub);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

test("a failed sign job reads the completed sign job's log through the jobs API, because its own run's log is refused while it runs", () => {
  setup({ pushed: pushedBoth(), resolves: resolvedBoth() });
  const result = verify("failure");
  expect(result.status).toBe(0);
  expect(calls()).toContain(
    "gh api repos/corekraft/example-app-images/actions/jobs/11/logs",
  );
  expect(calls().filter((call) => call.startsWith("gh run view"))).toEqual([]);
});

test("a failed sign job passes only when each pushed digest resolves and cosign reports no signature", () => {
  setup({ pushed: pushedBoth(), resolves: resolvedBoth() });
  const result = verify("failure");
  expect(result.status).toBe(0);
  expect(result.stdout).toContain(
    `web: ${base}/web@${digests.web} has no signature`,
  );
  expect(result.stdout).toContain(
    `api: ${base}/api@${digests.api} has no signature`,
  );
  expect(calls()).toContain(
    `docker buildx imagetools inspect ${base}/web@${digests.web} --format {{.Manifest.Digest}}`,
  );
});

test("a failed sign job fails when the version tag resolves", () => {
  setup({
    pushed: pushedBoth(),
    resolves: [`${base}/web:${tag} ${digests.web}`],
  });
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/resolves, but the sign job ended failure/);
  expect(result.stdout).not.toMatch(/has no signature/);
});

test("a failed sign job never says a digest has no signature when the registry does not have that digest", () => {
  setup({ pushed: pushedBoth() });
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/does not have it/);
  expect(result.stdout).not.toMatch(/has no signature/);
});

test("a failed sign job never says a digest has no signature when cosign fails for another reason", () => {
  setup({
    pushed: pushedBoth(),
    resolves: resolvedBoth(),
    cosignBroken: [`${base}/web@${digests.web}`],
  });
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stdout).not.toMatch(/has no signature/);
  expect(result.stderr).toMatch(/cosign could not check/);
});

test("a failed sign job fails when a pushed digest is signed after all", () => {
  setup({
    pushed: pushedBoth(),
    resolves: resolvedBoth(),
    signed: [`${base}/web@${digests.web}`],
  });
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/is signed, but the sign job ended failure/);
});

test("a failed sign job fails when the build pushed no digest for an image, because no signature can be ruled out", () => {
  setup({ pushed: [digestLine("web", digests.web)], resolves: resolvedBoth() });
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/pushed no digest for api/);
  expect(result.stdout).not.toMatch(/has no signature/);
});

test("a failed sign job fails when the build pushed no digest at all", () => {
  setup({ pushed: [] });
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/pushed no digest for web/);
  expect(calls().filter((call) => call.startsWith("cosign"))).toEqual([]);
});

test("a failed sign job fails when its log cannot be read, because the pushed digests are then unknown", () => {
  setup({ pushed: pushedBoth(), logUnreadable: true });
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/could not read the logs of run 7/);
});

test("a successful sign job fails when the version tag is missing", () => {
  setup({ pushed: pushedBoth() });
  const result = verify("success");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/the sign job succeeded but .* is missing/);
});

test("a successful sign job passes when each tag resolves to a digest that cosign verifies with three attestations", () => {
  setup({
    pushed: pushedBoth(),
    resolves: [
      `${base}/web:${tag} ${digests.web}`,
      `${base}/api:${tag} ${digests.api}`,
    ],
    signed: [`${base}/web@${digests.web}`, `${base}/api@${digests.api}`],
  });
  const result = verify("success");
  expect(result.status).toBe(0);
  expect(result.stdout).toContain(
    `web: ${base}/web@${digests.web} is signed, with three attestations`,
  );
  expect(
    calls().filter((call) => call.includes("verify-attestation")),
  ).toHaveLength(6);
});
