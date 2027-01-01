import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanGitEnv } from "../src/testing/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");
const WORKFLOW = join(repo, ".github/workflows/integration.yml");
const RESOLVE_RANGE = join(repo, ".github/scripts/resolve-check-range.sh");
const gitEnv = cleanGitEnv();

type Workflow = {
  on: unknown;
  concurrency: unknown;
  jobs: Record<
    string,
    { needs?: unknown; if?: string; steps?: { id?: string; run?: string }[] }
  >;
};

const workflow = (): Workflow =>
  JSON.parse(
    execFileSync("yq", ["-o=json", ".", WORKFLOW], { encoding: "utf8" }),
  );

function scriptOf(job: string, id?: string): string {
  const steps = workflow().jobs[job]?.steps ?? [];
  const run = steps.find((s) => (id ? s.id === id : s.run))?.run;
  if (run === undefined) {
    throw new Error(`No run script in job ${job} of ${WORKFLOW}. Restore it.`);
  }
  return run;
}

const BASH = ["--noprofile", "--norc", "-eo", "pipefail", "-c"];

type Jobs = { kore: boolean; harness: boolean };
type Edit =
  | { kind: "write" | "delete"; path: string }
  | { kind: "rename"; from: string; to: string };

const BOTH: Jobs = { kore: true, harness: true };
const HARNESS: Jobs = { kore: false, harness: true };
const write = (path: string): Edit => ({ kind: "write", path });
const remove = (path: string): Edit => ({ kind: "delete", path });
const move = (from: string, to: string): Edit => ({ kind: "rename", from, to });

const BASELINE = [
  "docs/index.md",
  "tools/harness/a.ts",
  "tools/harness/old.ts",
  "tools/harness/src/flow/report.ts",
  "tools/harness/src/session/other.ts",
];

let fixture = "";
let base = "";

const git = (...args: string[]) =>
  String(execFileSync("git", args, { cwd: fixture, env: gitEnv })).trim();

function putFile(path: string, text = "base\n"): void {
  mkdirSync(dirname(join(fixture, path)), { recursive: true });
  writeFileSync(join(fixture, path), text);
}

function runFilter(event: string, head = "", from = ""): Jobs {
  const output = join(fixture, ".git", "github-output");
  writeFileSync(output, "");
  const run = spawnSync("bash", [...BASH, scriptOf("changes", "filter")], {
    cwd: fixture,
    env: {
      ...gitEnv,
      EVENT_NAME: event,
      RANGE: event === "pull_request" ? "true" : "false",
      BASE_SHA: from,
      HEAD_SHA: head,
      GITHUB_OUTPUT: output,
    },
    encoding: "utf8",
  });
  expect(run.status, run.stderr).toBe(0);
  const text = readFileSync(output, "utf8");
  return {
    kore: text.includes("kore=true"),
    harness: text.includes("harness=true"),
  };
}

function outputsOf(path: string): Record<string, string> {
  return Object.fromEntries(
    readFileSync(path, "utf8")
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const at = line.indexOf("=");
        return [line.slice(0, at), line.slice(at + 1)];
      }),
  );
}

function pushRangeStartsBothJobs(): void {
  putFile("docs/index.md", "changed\n");
  git("add", "-A");
  git("commit", "-q", "-m", "docs change");
  const head = git("rev-parse", "HEAD");
  try {
    const resolvedPath = join(fixture, ".git", "range-output");
    writeFileSync(resolvedPath, "");
    const resolved = spawnSync("bash", [RESOLVE_RANGE], {
      cwd: fixture,
      env: {
        ...gitEnv,
        EVENT_NAME: "push",
        REF_NAME: "main",
        SHA: head,
        PR_BASE: "",
        PR_HEAD: "",
        PUSH_BEFORE: base,
        GITHUB_OUTPUT: resolvedPath,
      },
      encoding: "utf8",
    });
    expect(resolved.status, resolved.stderr).toBe(0);
    const range = outputsOf(resolvedPath);
    expect(range.range).toBe("false");

    const filterPath = join(fixture, ".git", "github-output");
    writeFileSync(filterPath, "");
    const filtered = spawnSync(
      "bash",
      [...BASH, scriptOf("changes", "filter")],
      {
        cwd: fixture,
        env: {
          ...gitEnv,
          RANGE: range.range,
          BASE_SHA: range.base,
          HEAD_SHA: range.head,
          GITHUB_OUTPUT: filterPath,
        },
        encoding: "utf8",
      },
    );
    expect(filtered.status, filtered.stderr).toBe(0);
    const output = readFileSync(filterPath, "utf8");
    expect(output).toContain("kore=true");
    expect(output).toContain("harness=true");
  } finally {
    git("reset", "-q", "--hard", base);
    git("clean", "-fdq");
  }
}

function change(...edits: Edit[]): Jobs {
  git("reset", "-q", "--hard", base);
  git("clean", "-fdq");
  for (const edit of edits) {
    if (edit.kind === "rename") {
      git("mv", edit.from, edit.to);
    } else if (edit.kind === "delete") {
      git("rm", "-q", edit.path);
    } else {
      putFile(edit.path, "changed\n");
    }
  }
  git("add", "-A");
  git("commit", "-q", "-m", "change");
  return runFilter("pull_request", git("rev-parse", "HEAD"), base);
}

const PATHS: [string, Jobs][] = [
  [".claude/hooks/guard.mjs", BOTH],
  ["ast-grep/rules/no-any.yml", BOTH],
  [".github/workflows/integration.yml", BOTH],
  ["tools/kore/.husky/pre-commit", BOTH],
  ["tools/kore/package.json", BOTH],
  ["tools/kore/scripts/nightly.sh", BOTH],
  ["tools/kore/vitest.integration.config.ts", BOTH],
  ["tools/harness/src/session/panes-core.ts", BOTH],
  ["tools/harness/src/session/panes-window-check.ts", BOTH],
  ["tools/harness/osv-scanner.toml", BOTH],
  [".mise.toml", HARNESS],
  [".sops.yaml", HARNESS],
  ["infra/environments/local/environment.yaml", BOTH],
  ["infra/environments/vps/environment.yaml", BOTH],
  ["infra/environments/managed-example/environment.yaml", BOTH],
  ["infra/environments/nonprod/environment.yaml", BOTH],
  ["infra/environments/prod/environment.yaml", BOTH],
  ["infra/catalog/flags.yaml", BOTH],
  ["infra/hosts/vps/inventory.yaml", BOTH],
  ["infra/hosts/vps/roles/agents/tasks/main.yaml", BOTH],
  ["infra/hosts/vps/roles/agents/defaults/main.yaml", BOTH],
  ["infra/hosts/vps/roles/agents/templates/gh-reader.conf.j2", BOTH],
  ["infra/hosts/vps/roles/agents/templates/kore-ledger-copy.service.j2", BOTH],
  ["infra/hosts/vps/roles/agents/files/kore-ledger-copy.timer", BOTH],
  ["infra/hosts/vps/roles/agents/files/gh-reader-wrapper", BOTH],
  [".claude/guardrails.yaml", HARNESS],
  [".claude/skills/plan-feature", HARNESS],
  ["skills/plan-feature/SKILL.md", HARNESS],
  ["skills/plan-feature/worked-example.json", HARNESS],
  ["tools/image-secret-scan/scan.py", HARNESS],
  [
    "infra/environments/nonprod/services/undercurrent.release.json",
    { kore: true, harness: false },
  ],
  ["tools/harness/src/flow/report.ts", HARNESS],
  [".github/workflows/check.yml", HARNESS],
  ["tools/kore/src/runtime/runner.ts", { kore: true, harness: false }],
  ["docs/index.md", { kore: false, harness: false }],
  [".claude/settings.json", { kore: false, harness: false }],
  [".claude/agents/reviewer.md", { kore: false, harness: false }],
  ["skills/handoff/SKILL.md", { kore: false, harness: false }],
  [".codex/config.toml", { kore: false, harness: false }],
];

describe("the integration path filter", () => {
  beforeAll(() => {
    fixture = mkdtempSync(join(tmpdir(), "harness-integration-path-"));
    git("init", "-q");
    git("config", "user.name", "kore-test");
    git("config", "user.email", "kore-test@example.invalid");
    git("config", "commit.gpgsign", "false");
    git("config", "core.hooksPath", "/dev/null");
    BASELINE.forEach((path) => putFile(path));
    git("add", "-A");
    git("commit", "-q", "-m", "baseline");
    base = git("rev-parse", "HEAD");
  });

  afterAll(() => rmSync(fixture, { recursive: true, force: true }));

  it.each(PATHS)(
    "a pull request that changes %s starts the jobs %j",
    (path, jobs) => {
      expect(change(write(path))).toEqual(jobs);
    },
  );

  it.each<[string, Jobs, Edit]>([
    ["deletes under tools/harness", BOTH, remove("tools/harness/old.ts")],
    [
      "renames within tools/harness",
      BOTH,
      move("tools/harness/a.ts", "tools/harness/b.ts"),
    ],
    ["renames out of tools/harness", BOTH, move("tools/harness/a.ts", "a.md")],
    [
      "renames into tools/harness",
      HARNESS,
      move("docs/index.md", "tools/harness/index.md"),
    ],
  ])("a pull request that %s starts the jobs %j", (_label, jobs, edit) => {
    expect(change(edit)).toEqual(jobs);
  });

  it.each(["push", "workflow_dispatch"])(
    "a %s event starts both jobs, without diffing",
    (event) => expect(runFilter(event)).toEqual(BOTH),
  );

  it(
    "a push resolves range=false, and that range starts both jobs",
    pushRangeStartsBothJobs,
  );
});
