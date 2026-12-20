import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, matchesGlob, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanGitEnv } from "../src/testing/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const harness = resolve(here, "..");
const kore = resolve(here, "../../kore");
const repo = resolve(here, "../../..");
const WORKFLOW = join(repo, ".github/workflows/integration.yml");
const gitEnv = cleanGitEnv();

type Config = { test: { include?: string[]; exclude?: string[] } };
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

const scriptsOf = (dir: string) =>
  (
    JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    }
  ).scripts;

const matchesAny = (patterns: string[] | undefined, file: string) =>
  (patterns ?? []).some((pattern) => matchesGlob(file, pattern));

it("runs the guard-bundle startup spec from the harness integration config", async () => {
  const { default: config } = (await import(
    join(harness, "vitest.integration.config.ts")
  )) as { default: Config };

  expect(
    matchesAny(config.test.include, "integration/guard-bundle.spec.ts"),
  ).toBe(true);
});

it("runs the integration tier one file at a time, with the hook-case timeout", async () => {
  const { default: config } = (await import(
    join(harness, "vitest.integration.config.ts")
  )) as {
    default: { test: { fileParallelism?: boolean; testTimeout?: number } };
  };

  expect(config.test.fileParallelism).toBe(false);
  expect(config.test.testTimeout).toBe(60_000);
});

it("moves the guard-bundle startup spec out of tests/, and out of the default bundle run", async () => {
  expect(existsSync(join(harness, "tests/guard-bundle.spec.ts"))).toBe(false);
  expect(existsSync(join(harness, "integration/guard-bundle.spec.ts"))).toBe(
    true,
  );

  const { default: config } = (await import(
    join(harness, "vitest.config.ts")
  )) as {
    default: {
      test: { projects: { test: Config["test"] & { name: string } }[] };
    };
  };
  const bundle = config.test.projects.find((p) => p.test.name === "bundle");

  expect(matchesAny(bundle?.test.include, "tests/guard-bundle.spec.ts")).toBe(
    false,
  );
});

it("gives kore an integration config that picks up integration specs only", async () => {
  const { default: config } = (await import(
    join(kore, "vitest.integration.config.ts")
  )) as { default: Config };

  expect(matchesAny(config.test.include, "integration/a.ts")).toBe(true);
  expect(matchesAny(config.test.include, "src/a.spec.ts")).toBe(false);
});

it("runs each package's integration tier from its own test:integration script", () => {
  expect(scriptsOf(harness)["test:integration"]).toBe(
    "vitest run --config vitest.integration.config.ts",
  );
  expect(scriptsOf(kore)["test:integration"]).toBe(
    "vitest run --config vitest.integration.config.ts --passWithNoTests",
  );
});

it("runs both packages' tiers from one local command", () => {
  const mise = readFileSync(join(repo, ".mise.toml"), "utf8");

  expect(mise).toMatch(
    /\[tasks\.test-integration\]\n(?:.*\n)*?run = \["npm --prefix tools\/kore run test:integration", "mise run test-integration-harness"\]/,
  );
});

it("runs each package's tier from its own task, so the merge check can run the two in parallel", () => {
  const mise = readFileSync(join(repo, ".mise.toml"), "utf8");

  expect(mise).toMatch(
    /\[tasks\.test-integration-kore\]\n(?:.*\n)*?run = "npm --prefix tools\/kore run test:integration"\n/,
  );
  expect(mise).toMatch(
    /\[tasks\.test-integration-harness\]\n(?:.*\n)*?run = "mise install yq && mise exec -- npm --prefix tools\/harness run test:integration"\n/,
  );
});

it("runs the integration tier in the nightly workflow, so its result shows in the run", () => {
  const nightly = readFileSync(
    join(repo, ".github/workflows/nightly.yml"),
    "utf8",
  );

  expect(nightly).toMatch(/^\s+run: mise run test-integration$/m);
});

it("runs on push to main, each pull request and each manual dispatch, one run per pull request with the older heads cancelled, a run of its own for each other run, and the aggregate after both tier jobs", () => {
  expect(workflow()).toMatchObject({
    on: {
      pull_request: null,
      push: { branches: ["main"] },
      workflow_dispatch: null,
    },
    concurrency: {
      group: expect.stringContaining("github.event.pull_request.number"),
      "cancel-in-progress": "${{ github.event_name == 'pull_request' }}",
    },
    jobs: {
      integration: {
        if: "always()",
        needs: ["changes", "integration-kore", "integration-harness"],
      },
    },
  });
});

it.each([
  ["kore", "integration-kore"],
  ["harness", "integration-harness"],
])("gates the %s tier job on its own path filter output", (pkg, job) => {
  const { needs, if: condition, steps } = workflow().jobs[job] ?? {};

  expect({ needs, condition }).toEqual({
    needs: "changes",
    condition: `needs.changes.outputs.${pkg} == 'true'`,
  });
  expect(steps?.map((s) => s.run)).toContain(
    `mise run test-integration-${pkg}`,
  );
});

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

  it.each([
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
    ["tools/harness/src/flow/report.ts", HARNESS],
    [".github/workflows/check.yml", HARNESS],
    ["tools/kore/src/runtime/runner.ts", { kore: true, harness: false }],
    ["docs/index.md", { kore: false, harness: false }],
    [".claude/settings.json", { kore: false, harness: false }],
    [".claude/agents/reviewer.md", { kore: false, harness: false }],
    ["skills/handoff/SKILL.md", { kore: false, harness: false }],
    [".codex/config.toml", { kore: false, harness: false }],
  ])("a pull request that changes %s starts the jobs %j", (path, jobs) => {
    expect(change(write(path))).toEqual(jobs);
  });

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
});

const unitSpecs = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return unitSpecs(path);
    }
    return entry.name.endsWith(".spec.ts") ? [path] : [];
  });

it("starts no process and reads no built bundle in any harness unit spec", () => {
  const offenders = [
    ...unitSpecs(join(harness, "src")),
    ...unitSpecs(join(harness, "tests")),
  ].flatMap((file) => {
    const text = readFileSync(file, "utf8");
    const found: string[] = [];
    if (
      /^import(?! type)[^;]*from ["'](?:node:)?child_process["']/m.test(text) &&
      !/vi\.mock\(["'](?:node:)?child_process["']/.test(text)
    ) {
      found.push("imports child_process unmocked");
    }
    if (/readFile(?:Sync)?\([^)]*harness\.mjs/.test(text)) {
      found.push("reads the built harness bundle");
    }
    return found.map((reason) => `${relative(harness, file)}: ${reason}`);
  });

  expect(offenders).toEqual([]);
});
