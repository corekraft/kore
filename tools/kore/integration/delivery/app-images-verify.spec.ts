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
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  base,
  cosignStub,
  digestLine,
  digests,
  dockerStub,
  ghStub,
  identity,
  miseStub,
  pushedBoth,
  registry,
  repo,
  resolvedBoth,
  script,
  sha,
  signedBoth,
  tag,
  tagsBoth,
} from "./app-images-verify-support.js";

let dir: string;
let bin: string;
let log: string;

function stub(name: string, lines: string[]): void {
  const path = join(bin, name);
  writeFileSync(path, `${lines.join("\n")}\n`);
  chmodSync(path, 0o755);
}

function list(name: string, items: string[] = []): void {
  writeFileSync(join(dir, name), `${items.join("\n")}\n`);
}

function setup(options: {
  resolves?: string[];
  signed?: string[];
  cosignBroken?: string[];
  cosignMismatch?: string[];
  attestationMissing?: string[];
  pushed?: string[];
  logUnreadable?: boolean;
  jobsUnreadable?: boolean;
}): void {
  writeFileSync(
    join(dir, "jobs.json"),
    '{"jobs":[{"id":11,"name":"app-images / sign","status":"completed","conclusion":"failure"},{"id":12,"name":"verify","status":"in_progress","conclusion":null}]}\n',
  );
  list("resolves", options.resolves);
  list("signed", options.signed);
  list("cosign-broken", options.cosignBroken);
  list("cosign-mismatch", options.cosignMismatch);
  list("attestation-missing", options.attestationMissing);
  writeFileSync(
    join(dir, "sign.log"),
    (options.pushed ?? [])
      .map((line) => `app-images / build\t2026-12-07T00:00:00Z\t${line}\n`)
      .join(""),
  );
  if (options.logUnreadable) {
    writeFileSync(join(dir, "log-unreadable"), "");
  }
  if (options.jobsUnreadable) {
    writeFileSync(join(dir, "jobs-unreadable"), "");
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

test("a failed sign job fails when cosign reports a signature that does not match the identity, because a signature then exists", () => {
  setup({
    pushed: pushedBoth(),
    resolves: resolvedBoth(),
    cosignMismatch: [`${base}/web@${digests.web}`],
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

test("a failed sign job whose jobs cannot be listed tells the person to grant the verify job actions: read in the caller file", () => {
  setup({ pushed: pushedBoth(), jobsUnreadable: true });
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(
    "grant the verify job actions: read in tools/kore/integration/delivery/fixtures/app-images-caller/app-images.yml",
  );
  expect(result.stderr).not.toMatch(/in the kore workflow/);
});

test("a failed sign job whose logs cannot be read tells the person to grant the verify job actions: read in the caller file", () => {
  setup({ pushed: pushedBoth(), logUnreadable: true });
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(
    "grant the verify job actions: read in tools/kore/integration/delivery/fixtures/app-images-caller/app-images.yml",
  );
  expect(result.stderr).not.toMatch(/in the kore workflow/);
});

test("a failed sign job whose registry read is refused tells the person to grant the verify job packages: read in the caller file", () => {
  setup({ pushed: pushedBoth() });
  writeFileSync(join(dir, "docker-broken"), `${base}/web:${tag}\n`);
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(
    "grant the verify job packages: read in tools/kore/integration/delivery/fixtures/app-images-caller/app-images.yml",
  );
  expect(result.stderr).not.toMatch(/make the registry login/);
});

test("a transient failure tells the person to run all jobs of the workflow run again, because a second run of the verify job reads the same sign log", () => {
  setup({ pushed: pushedBoth() });
  writeFileSync(join(dir, "docker-broken"), `${base}/web:${tag}\n`);
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(
    /Run all jobs of the workflow run again, only for a transient failure/,
  );
  expect(result.stderr).not.toMatch(/rerun of this job/);
});

test("a successful sign job fails when the version tag is missing", () => {
  setup({ pushed: pushedBoth() });
  const result = verify("success");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/the sign job succeeded but .* is missing/);
});

const notFixedByRerun: Array<
  [string, string, Parameters<typeof setup>[0], RegExp]
> = [
  ["a missing version tag", "success", { pushed: pushedBoth() }, /is missing/],
  [
    "a digest with no signature",
    "success",
    { pushed: pushedBoth(), resolves: tagsBoth },
    /has no valid signature/,
  ],
  [
    "a digest with no attestation",
    "success",
    {
      pushed: pushedBoth(),
      resolves: tagsBoth,
      signed: signedBoth,
      attestationMissing: [`${base}/web@${digests.web}`],
    },
    /has no urn:kore:eval-result:v1 attestation/,
  ],
  [
    "a pushed image with no digest",
    "failure",
    { pushed: [digestLine("web", digests.web)], resolves: resolvedBoth() },
    /pushed no digest for api/,
  ],
  [
    "a pushed digest the registry lacks",
    "failure",
    { pushed: pushedBoth() },
    /does not have it/,
  ],
];

test.each(notFixedByRerun)(
  "%s says a new kore commit is the fix, not a rerun, because a rerun keeps the pinned SHA",
  (_name, needs, options, message) => {
    setup(options);
    const result = verify(needs);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(message);
    expect(result.stderr).toMatch(/new kore commit/);
    expect(result.stderr).not.toMatch(/rerun the workflow|then rerun/);
  },
);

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
