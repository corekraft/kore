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
const START = ".github/scripts/start-release-checks.sh";
const BRANCH = "release-please--branches--main";
const gitEnv = cleanGitEnv();

type Step = {
  id?: string;
  uses?: string;
  run?: string;
  env?: Record<string, string>;
};
type Job = {
  needs?: string;
  if?: string;
  concurrency?: Record<string, unknown>;
  permissions?: Record<string, string>;
  env?: Record<string, string>;
  steps?: Step[];
};
type Workflow = { on: Record<string, unknown>; jobs: Record<string, Job> };

const workflow = (file: string): Workflow =>
  JSON.parse(
    execFileSync(
      "yq",
      ["-o=json", ".", join(repo, ".github/workflows", file)],
      { encoding: "utf8" },
    ),
  );

const JOB_NAMES: Record<string, string[]> = {
  "check.yml": [
    "fast",
    "scan",
    "changes",
    "release-images-build",
    "undercurrent",
    "flag-service",
    "barrel-rule",
    "validate-catalogs",
    "static-checks",
    "base-image-node-version",
    "unit-kore-shard-1",
    "unit-kore-shard-2",
    "unit-kore",
    "knowledge-base",
    "check",
  ],
  "integration.yml": [
    "changes",
    "integration-kore",
    "integration-harness",
    "integration",
  ],
  "release.yaml": [
    "integration",
    "release-please",
    "dispatch",
    "guard",
    "release",
    "mirror",
    "attach-lock",
    "attach-template-lock",
    "attach-backstage-lock",
    "attach-kore-backup-lock",
    "attach-keycloak-image-lock",
    "attach-canary-prober-lock",
    "attach-kore-uptime-publisher-lock",
    "charts",
    "charts-main",
    "attach-chart-lock",
  ],
};

let fixture = "";
let first = "";
let release = "";
let main = "";

const git = (...args: string[]) =>
  String(execFileSync("git", args, { cwd: fixture, env: gitEnv })).trim();

function commit(name: string): string {
  writeFileSync(join(fixture, name), `${name}\n`);
  git("add", "-A");
  git("commit", "-q", "-m", name);
  return git("rev-parse", "HEAD");
}

beforeAll(() => {
  fixture = mkdtempSync(join(tmpdir(), "harness-release-checks-"));
  git("init", "-q", "-b", "main");
  git("config", "user.name", "kore-test");
  git("config", "user.email", "kore-test@example.invalid");
  git("config", "commit.gpgsign", "false");
  git("config", "core.hooksPath", "/dev/null");
  first = commit("base.txt");
  git("switch", "-q", "-c", BRANCH);
  release = commit("release.txt");
  git("switch", "-q", "main");
  main = commit("main.txt");
  git("update-ref", "refs/remotes/origin/main", main);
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

describe("the range a check diffs", () => {
  it("a dispatched run on the release branch diffs its commit from the merge base with main", () => {
    expect(
      resolveRange({
        EVENT_NAME: "workflow_dispatch",
        REF_NAME: BRANCH,
        SHA: release,
      }),
    ).toEqual({ range: "true", base: first, head: release });
  });

  it("a dispatched run on main diffs its commit from the commit before it, with no range", () => {
    expect(
      resolveRange({ EVENT_NAME: "workflow_dispatch", REF_NAME: "main", SHA: main }),
    ).toEqual({ range: "false", base: first, head: main });
  });

  it("a dispatched run on another branch gives no range, so it keeps the merge base with main", () => {
    expect(
      resolveRange({
        EVENT_NAME: "workflow_dispatch",
        REF_NAME: "batch/x",
        SHA: release,
      }),
    ).toEqual({ range: "false", base: first, head: release });
  });

  it("a pull request keeps the base and head of its event", () => {
    expect(
      resolveRange({
        EVENT_NAME: "pull_request",
        REF_NAME: BRANCH,
        SHA: release,
        PR_BASE: first,
        PR_HEAD: release,
      }),
    ).toEqual({ range: "true", base: first, head: release });
  });

  it("a push keeps the commit before it as its base, with no range", () => {
    expect(
      resolveRange({
        EVENT_NAME: "push",
        REF_NAME: "main",
        SHA: main,
        PUSH_BEFORE: first,
      }),
    ).toEqual({ range: "false", base: first, head: main });
  });
});

describe("the dispatched run in the check and integration workflows", () => {
  it.each(["check.yml", "integration.yml"])(
    "%s starts on a workflow_dispatch",
    (file) => {
      expect(Object.keys(workflow(file).on)).toContain("workflow_dispatch");
    },
  );

  it.each(["check.yml", "integration.yml"])(
    "%s reads each base and head from the range step",
    (file) => {
      const envs = Object.values(workflow(file).jobs)
        .flatMap((job) => job.steps ?? [])
        .flatMap((step) => Object.entries(step.env ?? {}));
      const ranged = envs.filter(([key]) =>
        /^(BASE_SHA|HEAD_SHA|SCAN_PR_(BASE|HEAD)_SHA)$/.test(key),
      );
      expect(ranged.length).toBeGreaterThan(0);
      for (const [key, value] of ranged) {
        expect(value, key).toContain("steps.range.outputs.");
      }
    },
  );

  it.each(["check.yml", "integration.yml"])(
    "%s filters by the range step, not by the event alone",
    (file) => {
      const steps = workflow(file).jobs.changes?.steps ?? [];
      const range = steps.findIndex((s) => s.id === "range");
      const filter = steps.findIndex((s) => s.id === "filter");
      expect(range).toBeGreaterThanOrEqual(0);
      expect(range).toBeLessThan(filter);
      expect(steps[range]?.run).toBe(`bash ${RESOLVE}`);
      expect(steps[filter]?.env?.RANGE).toBe("${{ steps.range.outputs.range }}");
      expect(steps[filter]?.run).toContain('if [ "$RANGE" != true ]; then');
    },
  );

  it("the scan job runs on a dispatch and hands the secret scan the range only when there is one", () => {
    const scan = workflow("check.yml").jobs.scan;
    expect(scan?.if).toBeUndefined();
    expect(scan?.steps?.some((s) => s.id === "range")).toBe(true);
    const step = scan?.steps?.find((s) => s.run === "mise run scan");
    expect(step?.env).toEqual({
      SCAN_PR_BASE_SHA:
        "${{ steps.range.outputs.range == 'true' && steps.range.outputs.base || '' }}",
      SCAN_PR_HEAD_SHA:
        "${{ steps.range.outputs.range == 'true' && steps.range.outputs.head || '' }}",
    });
  });

  it("the release image build job is gated by the release_images output of changes", () => {
    expect(workflow("check.yml").jobs["release-images-build"]?.if).toBe(
      "needs.changes.outputs.release_images == 'true'",
    );
  });

  it.each(Object.entries(JOB_NAMES))(
    "%s keeps every job name it had",
    (file, names) => {
      const jobs = Object.keys(workflow(file).jobs).filter(
        (name) => name !== "release-checks",
      );
      if (file === "release.yaml") {
        expect(jobs).toEqual(names);
      } else {
        expect(jobs).toEqual(expect.arrayContaining(names));
      }
    },
  );
});

const DISPATCH_EXCEPTIONS: Record<string, string> = {};

const runsOnDispatch = (condition?: string) =>
  !condition ||
  condition.trim() === "always()" ||
  condition
    .split("||")
    .every((term) => /^needs\.changes\.outputs\.\w+ == 'true'$/.test(term.trim()));

describe("the dispatch gate of the check and integration jobs", () => {
  it.each(["check.yml", "integration.yml"])(
    "%s runs each job on a dispatch unless DISPATCH_EXCEPTIONS names it",
    (file) => {
      const offenders = Object.entries(workflow(file).jobs)
        .filter(
          ([name, job]) =>
            !Object.hasOwn(DISPATCH_EXCEPTIONS, name) && !runsOnDispatch(job.if),
        )
        .map(([name]) => name);
      expect(offenders, "gate each job on needs.changes.outputs, or add it to DISPATCH_EXCEPTIONS with a reason").toEqual([]);
    },
  );

  it("refuses a job whose if reads github.event_name", () => {
    expect(runsOnDispatch("github.event_name == 'pull_request'")).toBe(false);
  });
});

describe("the release-checks job of the release workflow", () => {
  const releaseWorkflow = () => workflow("release.yaml");
  const job = () => releaseWorkflow().jobs["release-checks"];

  it("starts after release-please, on main, and not on a schedule", () => {
    expect(job()?.needs).toBe("release-please");
    expect(job()?.if).toBe(
      "${{ !cancelled() && github.ref == 'refs/heads/main' && github.event_name != 'schedule' }}",
    );
  });

  it("queues its runs in one group and cancels none, so a late job never cancels a newer one", () => {
    expect(job()?.concurrency).toEqual({
      group: "release-checks",
      "cancel-in-progress": false,
      queue: "max",
    });
  });

  it("holds actions write and two read scopes, and no other new right", () => {
    expect(job()?.permissions).toEqual({
      actions: "write",
      contents: "read",
      "pull-requests": "read",
    });
  });

  it("is the only job that holds actions write besides dispatch and guard", () => {
    const holders = Object.entries(releaseWorkflow().jobs)
      .filter(([, j]) => j.permissions?.actions === "write")
      .map(([name]) => name);
    expect([...holders].sort()).toEqual(["dispatch", "guard", "release-checks"]);
  });

  it("uses the job token and no secret", () => {
    expect(job()?.env).toEqual({
      GH_TOKEN: "${{ github.token }}",
      GH_REPO: "${{ github.repository }}",
    });
    expect(JSON.stringify(job())).not.toContain("secrets.");
  });

  it("runs the start script after a checkout", () => {
    const steps = job()?.steps ?? [];
    const script = steps.findIndex((s) => s.run === `bash ${START}`);
    expect(script).toBeGreaterThan(0);
    expect(
      steps.slice(0, script).some((s) => s.uses?.startsWith("actions/checkout@")),
    ).toBe(true);
  });
});
