import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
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
import {
  artifactDigests,
  bareGit,
  buildOnlyRunUrl,
  cleanGitEnv,
  digestsIn,
  passingJobs,
  passingWorkflow,
  pushOutsideCommit,
  pushStaleBuildOnly,
  seedPassingRun,
  stepScript,
  writeArtifact,
  writeRunFiles,
  writeStubs,
} from "./app-images-proof-support.js";

const script = fileURLToPath(new URL("./app-images-proof.sh", import.meta.url));
const koreSha = "a".repeat(40);

let dir: string;
let bin: string;
let log: string;
let remote: string;

function buildOnly(sha: string, extra: Record<string, string> = {}) {
  const searchPath = `${bin}:${process.env["PATH"] ?? ""}`;
  return spawnSync("bash", [script, "build-only", sha], {
    encoding: "utf8",
    env: cleanGitEnv({
      PATH: searchPath,
      HOME: dir,
      STUB_DIR: dir,
      STUB_LOG: log,
      KORE_PROOF_STATE: join(dir, "state"),
      KORE_PROOF_REMOTE: remote,
      ...extra,
    }),
  });
}

function calls(): string[] {
  return existsSync(log)
    ? readFileSync(log, "utf8").split("\n").filter(Boolean)
    : [];
}

function expectNothingPushed(): void {
  expect(
    spawnSync("git", ["--git-dir", remote, "for-each-ref"], {
      encoding: "utf8",
      env: cleanGitEnv(),
    }).stdout,
  ).toBe("");
  expect(calls().join("\n")).not.toMatch(/repo create/);
}

function setVisibility(value: "true" | "false"): void {
  writeFileSync(join(dir, "visibility"), `${value}\n`);
}

function setWorkflow(text: string): void {
  writeFileSync(join(dir, "workflow"), text);
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "app-images-build-only-"));
  bin = join(dir, "bin");
  mkdirSync(bin);
  log = join(dir, "calls.log");
  remote = join(dir, "example-app-images.git");
  execFileSync("git", ["init", "--bare", "--quiet", "-b", "main", remote], {
    env: cleanGitEnv(),
  });
  writeStubs(bin);
  writeArtifact(dir);
  setVisibility("true");
  setWorkflow(passingWorkflow);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

test("refuses a short SHA and pushes nothing", () => {
  const result = buildOnly("a".repeat(39));
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/40-character/);
  expect(calls()).toEqual([]);
  expectNothingPushed();
});

test("refuses a repository that is public, creates none and pushes nothing", () => {
  setVisibility("false");
  const result = buildOnly(koreSha);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/example-app-images is public/);
  expectNothingPushed();
});

test("refuses a repository that gh cannot find, creates none and pushes nothing", () => {
  rmSync(join(dir, "visibility"));
  const result = buildOnly(koreSha);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(
    /gh could not read corekraft\/example-app-images/,
  );
  expectNothingPushed();
});

test("refuses a workflow with no sign job, and pushes nothing", () => {
  setWorkflow(passingWorkflow.replace(/  sign:[\s\S]*$/, ""));
  const result = buildOnly(koreSha);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/has no sign job/);
  expectNothingPushed();
});

test("refuses a sign job that has an if:, and pushes nothing", () => {
  setWorkflow(
    passingWorkflow.replace(
      "    needs: build-jib\n",
      "    needs: build-jib\n    if: always()\n",
    ),
  );
  const result = buildOnly(koreSha);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/sign job has an if:/);
  expect(result.stderr).toMatch(/Fix: remove the if:/);
  expectNothingPushed();
});

test("refuses a sign job that does not need build-jib, and pushes nothing", () => {
  setWorkflow(passingWorkflow.replace("    needs: build-jib\n", ""));
  const result = buildOnly(koreSha);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/sign job does not need build-jib/);
  expectNothingPushed();
});

test("refuses a workflow with continue-on-error, and pushes nothing", () => {
  setWorkflow(
    passingWorkflow.replace(
      "    runs-on: ubuntu-latest\n    steps:\n      - run: echo build",
      "    runs-on: ubuntu-latest\n    continue-on-error: true\n    steps:\n      - run: echo build",
    ),
  );
  const result = buildOnly(koreSha);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/continue-on-error/);
  expectNothingPushed();
});

test("pushes to build-only and never to main", () => {
  pushOutsideCommit(remote, join(dir, "seed"));
  const mainBefore = bareGit(remote, "rev-parse", "refs/heads/main");
  writeRunFiles(dir, passingJobs);
  buildOnly(koreSha);
  expect(bareGit(remote, "rev-parse", "refs/heads/main")).toBe(mainBefore);
  expect(
    bareGit(
      remote,
      "show",
      "refs/heads/build-only:.github/workflows/app-images.yml",
    ),
  ).toContain(`@${koreSha}`);
  expect(
    bareGit(remote, "show", "refs/heads/build-only:images.json"),
  ).toContain('"builder": "jib"');
});

test("stops and pushes nothing when the fixture main branch is empty", () => {
  const result = buildOnly(koreSha);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/the fixture main branch is empty/);
  expectNothingPushed();
});

test("passes with build-image success, build-jib failure and sign skipped", () => {
  pushOutsideCommit(remote, join(dir, "seed"));
  writeRunFiles(dir, passingJobs);
  const result = buildOnly(koreSha);
  expect(result.status).toBe(0);
  expect(result.stdout).toContain(koreSha);
  expect(result.stdout).toContain(buildOnlyRunUrl);
  expect(result.stdout).toContain("app-images / build-jib failure");
});

test("fails and names the run when a sign job is not skipped", () => {
  pushOutsideCommit(remote, join(dir, "seed"));
  writeRunFiles(dir, { ...passingJobs, sign: "success" });
  const result = buildOnly(koreSha);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(buildOnlyRunUrl);
  expect(result.stderr).toMatch(/sign job ended success, not skipped/);
});

test("fails when build-image is not a success", () => {
  pushOutsideCommit(remote, join(dir, "seed"));
  writeRunFiles(dir, { ...passingJobs, "build-image": "failure" });
  const result = buildOnly(koreSha);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/build-image job ended failure, not success/);
});

test("reruns over an earlier build-only branch, and the branch moves to the new commit", () => {
  pushOutsideCommit(remote, join(dir, "seed"));
  const stale = pushStaleBuildOnly(remote);
  writeRunFiles(dir, passingJobs);
  const result = buildOnly(koreSha);
  expect(result.status).toBe(0);
  expect(bareGit(remote, "rev-parse", "refs/heads/build-only").trim()).not.toBe(
    stale,
  );
});

test("names the run that never finished, and not a second error", () => {
  pushOutsideCommit(remote, join(dir, "seed"));
  writeRunFiles(dir, passingJobs);
  writeFileSync(join(dir, "run-list.json"), "[]\n");
  const result = buildOnly(koreSha, {
    KORE_PROOF_POLLS: "1",
    KORE_PROOF_POLL_SECONDS: "0",
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/no finished run for commit/);
  expect(result.stderr).toMatch(/rerun build-only with the same SHA/);
  expect(result.stderr).not.toMatch(/could not read the jobs/);
});

test("fails when build-jib is not a failure", () => {
  pushOutsideCommit(remote, join(dir, "seed"));
  writeRunFiles(dir, { ...passingJobs, "build-jib": "success" });
  const result = buildOnly(koreSha);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/build-jib job ended success, not failure/);
});

test("prints one sha256 digest for each tar file of the artifact", () => {
  seedPassingRun(remote, dir);
  expect(digestsIn(buildOnly(koreSha).stdout)).toEqual(artifactDigests(dir));
});

test("fails and names the artifact when the artifact oci-images is missing", () => {
  seedPassingRun(remote, dir);
  rmSync(join(dir, "artifact"), { recursive: true });
  const result = buildOnly(koreSha);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/artifact oci-images/);
});

test("fails when crane prints no sha256 digest", () => {
  seedPassingRun(remote, dir);
  const result = buildOnly(koreSha, { CRANE_OUTPUT: "no digest" });
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/crane printed no sha256 digest/);
});

test("reads the workflow at the SHA it was given, from the kore repository", () => {
  buildOnly(koreSha);
  expect(calls()).toContain(
    `api -H Accept: application/vnd.github.raw repos/corekraft/kore/contents/.github/workflows/app-images.yml?ref=${koreSha}`,
  );
});

const workflowPath = fileURLToPath(
  new URL("../../../../.github/workflows/app-images.yml", import.meta.url),
);
const buildOnlyFixture = fileURLToPath(
  new URL("./fixtures/app-images-build-only", import.meta.url),
);
const callerPath = join(buildOnlyFixture, "app-images.yml");

function runBuildJibStep(app: string) {
  const stepPath = join(dir, "step.sh");
  writeFileSync(
    stepPath,
    stepScript(
      readFileSync(workflowPath, "utf8"),
      "Read the Jib entries of images.json and check their names",
    ),
  );
  const path = process.env["PATH"] ?? "";
  return spawnSync("bash", [stepPath], {
    encoding: "utf8",
    env: cleanGitEnv({
      PATH: path,
      HOME: dir,
      RUNNER_TEMP: dir,
      GITHUB_OUTPUT: join(dir, "github-output"),
      APP: app,
    }),
  });
}

test("the build-jib step exits non-zero on the build-only images.json, and names the absent context", () => {
  const result = runBuildJibStep(buildOnlyFixture);
  expect(result.status).not.toBe(0);
  expect(result.stderr).toMatch(
    /needs gradlew and build.gradle.kts in the context absent of the Jib image stop/,
  );
});

test("the caller has one job, app-images", () => {
  const lines = readFileSync(callerPath, "utf8").split("\n");
  const jobs = lines
    .slice(lines.indexOf("jobs:") + 1)
    .flatMap((line) => /^ {2}([a-z][\w-]*):$/.exec(line)?.[1] ?? []);
  expect(jobs).toEqual(["app-images"]);
});

test("the caller starts only on a push to the branch build-only", () => {
  const text = readFileSync(callerPath, "utf8");
  const onBlock = text.slice(
    text.indexOf("on:\n"),
    text.indexOf("\n\npermissions:"),
  );
  expect(onBlock).toBe("on:\n  push:\n    branches: [build-only]");
});
