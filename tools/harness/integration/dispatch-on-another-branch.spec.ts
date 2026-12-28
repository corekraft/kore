import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanGitEnv } from "../src/testing/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");
const RESOLVE = ".github/scripts/resolve-check-range.sh";
const gitEnv = cleanGitEnv();
const CHANGE = "batch/x";

let fixture = "";
let change = "";

const git = (...args: string[]) =>
  String(execFileSync("git", args, { cwd: fixture, env: gitEnv })).trim();

function commit(name: string): string {
  writeFileSync(join(fixture, name), `${name}\n`);
  git("add", "-A");
  git("commit", "-q", "-m", name);
  return git("rev-parse", "HEAD");
}

beforeAll(() => {
  fixture = mkdtempSync(join(tmpdir(), "harness-dispatch-another-branch-"));
  git("init", "-q", "-b", "main");
  git("config", "user.name", "kore-test");
  git("config", "user.email", "kore-test@example.invalid");
  git("config", "commit.gpgsign", "false");
  git("config", "core.hooksPath", "/dev/null");
  const first = commit("base.txt");
  git("switch", "-q", "-c", CHANGE);
  change = commit("change.txt");
  git("update-ref", "refs/remotes/origin/main", first);
});

afterAll(() => rmSync(fixture, { recursive: true, force: true }));

function resolveRange(env: Record<string, string>): Record<string, string> {
  const output = join(fixture, ".git", "resolve-output");
  writeFileSync(output, "");
  const run = spawnSync("bash", [join(repo, RESOLVE)], {
    cwd: fixture,
    env: cleanGitEnv({ ...process.env, GITHUB_OUTPUT: output, ...env }),
    encoding: "utf8",
  });
  expect(run.status, run.stderr).toBe(0);
  return Object.fromEntries(
    readFileSync(output, "utf8").trim().split("\n").map((line) => {
      const at = line.indexOf("=");
      return [line.slice(0, at), line.slice(at + 1)];
    }),
  );
}

function integrationTiers(range: Record<string, string>): Record<string, string> {
  const output = join(fixture, ".git", "filter-output");
  writeFileSync(output, "");
  const run = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", filterScript()], {
    cwd: fixture,
    env: cleanGitEnv({
      ...process.env,
      EVENT_NAME: "workflow_dispatch",
      RANGE: range.range,
      BASE_SHA: range.base,
      HEAD_SHA: range.head,
      GITHUB_OUTPUT: output,
    }),
    encoding: "utf8",
  });
  expect(run.status, run.stderr).toBe(0);
  return Object.fromEntries(
    readFileSync(output, "utf8").trim().split("\n").map((line) => {
      const at = line.indexOf("=");
      return [line.slice(0, at), line.slice(at + 1)];
    }),
  );
}

function filterScript(): string {
  type Step = { id?: string; run?: string };
  const workflow = JSON.parse(
    execFileSync("yq", ["-o=json", ".", join(repo, ".github/workflows/integration.yml")], {
      encoding: "utf8",
    }),
  ) as { jobs: Record<string, { steps?: Step[] }> };
  const script = workflow.jobs.changes?.steps?.find((s) => s.id === "filter")?.run;
  if (script === undefined) {
    throw new Error("integration.yml has no filter step in its changes job. Restore it.");
  }
  return script;
}

describe("a dispatch on another branch in the integration run", () => {
  it("runs harness and kore, both tiers, as it did before", () => {
    const range = resolveRange({
      EVENT_NAME: "workflow_dispatch",
      REF_NAME: CHANGE,
      SHA: change,
    });
    expect(integrationTiers(range)).toEqual({ harness: "true", kore: "true" });
  });
});
