import { execFileSync, spawnSync } from "node:child_process";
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
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test } from "vitest";
import { buildOnlyGhStub, cleanGitEnv } from "./app-images-proof-support.js";

const script = fileURLToPath(new URL("./app-images-proof.sh", import.meta.url));
const koreSha = "a".repeat(40);

let dir: string;
let bin: string;
let log: string;
let remote: string;

function stub(name: string, lines: string[]): void {
  const path = join(bin, name);
  writeFileSync(path, `${lines.join("\n")}\n`);
  chmodSync(path, 0o755);
}

function buildOnly(sha: string) {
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

const passingWorkflow = [
  "name: app-images",
  "jobs:",
  "  build-jib:",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - run: echo build",
  "  sign:",
  "    needs: build-jib",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - run: echo sign",
  "",
].join("\n");

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "app-images-build-only-"));
  bin = join(dir, "bin");
  mkdirSync(bin);
  log = join(dir, "calls.log");
  remote = join(dir, "example-app-images.git");
  execFileSync("git", ["init", "--bare", "--quiet", "-b", "main", remote], {
    env: cleanGitEnv(),
  });
  stub("gh", buildOnlyGhStub);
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

test("with each check true, exits with an error that says the build-only run is not added yet, and pushes nothing", () => {
  const result = buildOnly(koreSha);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/checks passed/);
  expect(result.stderr).toMatch(/the build-only run is not added yet/);
  expectNothingPushed();
});

test("reads the workflow at the SHA it was given, from the kore repository", () => {
  buildOnly(koreSha);
  expect(calls()).toContain(
    `api -H Accept: application/vnd.github.raw repos/corekraft/kore/contents/.github/workflows/app-images.yml?ref=${koreSha}`,
  );
});
