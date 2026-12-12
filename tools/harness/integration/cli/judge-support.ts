import { createHash } from "node:crypto";
import { judgeApproval } from "./judge-approval-support.js";
import { run } from "../../src/cli/index.js";
import { MERGE_JOBS, MERGE_STEP } from "../../src/judge/full-run-merge.js";
import { testHarness, type FakeResponse } from "../../src/testing/index.js";
export const REPO = "corekraft/kore";
export const BUNDLE = "file:///repo/skills/bin/harness.mjs";
export const LEDGER = "/repo/.kore/state/ledger.jsonl";
export const RUN_URL =
  "https://github.com/corekraft/kore/actions/runs/777/job/1";

export const BASE_SHA = "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
export const HEAD_SHA = "abc1234def5678abc1234def5678abc1234def56";

export const EVIDENCE_SECTION = [
  "## Evidence",
  "Head: `abc1234def56`",
  "### Run",
  "`npm test` exits 0",
  "### Diagram",
  "```mermaid\nflowchart LR\n  a --> b\n```",
  "### Proof",
  "`npx vitest run a.spec.ts` exits 1 at the merge base `1111111aaaaa`, so it proves the change.",
].join("\n\n");

const DECLARATION = "Safety pattern: no-behaviour-change\nIdea: #193";

const digest = (section: string): string =>
  `sha256:${createHash("sha256").update(section, "utf8").digest("hex")}`;

export interface ManifestSides {
  mergeBase: string;
  before: string;
  after: string;
}

export interface Comment {
  author?: string;
  createdAt?: string;
  body: string;
}

export interface Scenario {
  body?: string;
  rollup?: unknown[];
  comments?: Comment[];
  committedAt?: string;
  headSha?: string;
  baseSha?: string;
  manifest?: ManifestSides;
  env?: Record<string, string>;
  fullJobs?: { name: string; conclusion: string }[];
  runs?: { databaseId: number; headSha: string; url: string }[];
  diff?: string;
  git?: boolean;
  remote?: string;
  first?: FakeResponse[];
  files?: Record<string, string>;
  section?: string;
  evidence?: boolean;
}

export const INVENTORY = "/repo/.claude/guardrails.yaml";

export function inventoryWith(modes: Record<string, string> = {}): string {
  const items = [
    "ci",
    "scan",
    "coverage",
    "principles-review",
    "expand-step",
    "pattern-match",
    "evidence",
  ];
  return JSON.stringify({
    guardrails: items.map((item) => ({
      rule: `judge-${item}`,
      kind: "checklist",
      mode: modes[item] ?? (item === "evidence" ? "audit" : "enforce"),
      owner: "tools/harness/src/judge/checklist.ts",
    })),
  });
}

export const passing = [
  {
    name: "check",
    status: "COMPLETED",
    conclusion: "SUCCESS",
    detailsUrl: RUN_URL,
  },
  {
    name: "scan",
    status: "COMPLETED",
    conclusion: "SUCCESS",
    detailsUrl: RUN_URL,
  },
];

export const docsDiff = [
  "diff --git a/docs/index.md b/docs/index.md",
  "--- a/docs/index.md",
  "+++ b/docs/index.md",
  "@@ -1 +1 @@",
  "+more",
].join("\n");

export const REVIEWER = "reviewer-bot";
export const REVIEW_OK: Comment = { body: "principles-review: No violations." };

function manifestResponses(
  manifest: ManifestSides | undefined,
  headSha: string,
): FakeResponse[] {
  if (manifest === undefined) {
    return [];
  }
  const api = (args: readonly string[]) => args[0] === "api";
  return [
    {
      match: (c, a) =>
        c === "gh" && api(a) && a.some((x) => x.includes("/compare/")),
      result: { stdout: `${manifest.mergeBase}\n` },
    },
    {
      match: (c, a) =>
        c === "gh" &&
        api(a) &&
        a.at(-1) ===
          `repos/${REPO}/contents/tools/kore/package.json?ref=${manifest.mergeBase}`,
      result: { stdout: manifest.before },
    },
    {
      match: (c, a) =>
        c === "gh" &&
        api(a) &&
        a.at(-1) ===
          `repos/${REPO}/contents/tools/kore/package.json?ref=${headSha}`,
      result: { stdout: manifest.after },
    },
  ];
}

function evidenceResponses(
  s: Scenario,
  section: string | undefined,
): FakeResponse[] {
  const head = s.headSha ?? HEAD_SHA;
  const statuses =
    s.evidence === false || section === undefined
      ? []
      : [
          {
            context: "kore/evidence",
            description: digest(section),
            created_at: "2026-01-02T00:00:00Z",
          },
        ];
  return [
    {
      match: (c, a) =>
        c === "gh" &&
        a.includes(`repos/${REPO}/commits/${head}/statuses?per_page=100`),
      result: { stdout: JSON.stringify(statuses) },
    },
    {
      match: (c, a) =>
        c === "gh" && a.includes(`repos/${REPO}/pulls/42/commits?per_page=100`),
      result: { stdout: JSON.stringify([{ sha: head }]) },
    },
  ];
}

function bodyOf(s: Scenario): { section: string | undefined; body: string } {
  const section =
    s.section ?? (s.body === undefined ? EVIDENCE_SECTION : undefined);
  return { section, body: s.body ?? `${section ?? ""}\n\n${DECLARATION}` };
}

function fullRunResponses(s: Scenario): FakeResponse[] {
  return [
    {
      match: (c, a) => c === "gh" && a[0] === "run" && a[1] === "list",
      result: {
        stdout: JSON.stringify(
          s.runs ?? [
            { databaseId: 777, headSha: s.headSha ?? HEAD_SHA, url: RUN_URL },
          ],
        ),
      },
    },
    {
      match: (c, a) => c === "gh" && a[0] === "run" && a[1] === "view",
      result: {
        stdout: JSON.stringify({
          status: "completed",
          url: RUN_URL,
          jobs: s.fullJobs ?? [
            { name: "full", conclusion: "success" },
            ...MERGE_JOBS.map((name) => ({
              name,
              conclusion: "success",
              steps: [{ name: MERGE_STEP, conclusion: "success" }],
            })),
          ],
        }),
      },
    },
  ];
}

export function scenario(s: Scenario = {}) {
  const { section, body } = bodyOf(s);
  const responses: FakeResponse[] = [
    ...(s.first ?? []),
    {
      match: (c: string, a: readonly string[]) =>
        c === "git" && a.includes("--git-common-dir"),
      result:
        s.git === false
          ? { code: 128, stderr: "fatal: not a git repository" }
          : { stdout: "/repo/.git\n" },
    },
    {
      match: (c, a) => c === "git" && a[0] === "remote",
      result: {
        stdout: `${s.remote ?? "https://github.com/corekraft/kore.git"}\n`,
      },
    },
    {
      match: (c, a) => c === "gh" && a[0] === "pr" && a[1] === "view",
      result: {
        stdout: JSON.stringify({
          body,
          statusCheckRollup: s.rollup ?? passing,
          baseRefOid: s.baseSha ?? BASE_SHA,
          headRefOid: s.headSha ?? HEAD_SHA,
          commits: [
            { committedDate: "2025-12-31T00:00:00Z" },
            { committedDate: s.committedAt ?? "2026-01-01T00:00:00Z" },
          ],
          reviews: [judgeApproval(s.headSha ?? HEAD_SHA)],
          comments: (s.comments ?? [REVIEW_OK]).map((c) => ({
            body: c.body,
            author: { login: c.author ?? REVIEWER },
            createdAt: c.createdAt ?? "2026-01-02T00:00:00Z",
          })),
        }),
      },
    },
    {
      match: (c, a) => c === "gh" && a[0] === "pr" && a[1] === "diff",
      result: { stdout: s.diff ?? docsDiff },
    },
    ...manifestResponses(s.manifest, s.headSha ?? HEAD_SHA),
    ...evidenceResponses(s, section),
    ...fullRunResponses(s),
  ];
  const h = testHarness({
    env: s.env ?? {},
    responses,
    files: { [INVENTORY]: inventoryWith(), ...s.files },
  });
  h.deps.bundleUrl = BUNDLE;
  return h;
}

export type Harness = ReturnType<typeof scenario>;

export const precheck = (h: Harness, ...extra: string[]) =>
  run(
    ["judge", "precheck", "42", "--json", "--reviewer", REVIEWER, ...extra],
    h.deps,
  );

export const statusesPath = (repo: string = REPO, head: string = HEAD_SHA) =>
  `repos/${repo}/commits/${head}/statuses?per_page=100`;

export const namesRepo = (args: readonly string[], repo: string): boolean =>
  args[0] === "api"
    ? args.some((a) => a.startsWith(`repos/${repo}/`))
    : args.join(" ").includes(`--repo ${repo}`);

export const verbs = (h: Harness) =>
  h.runner.calls
    .filter((c) => c.command === "gh")
    .map((c) => `${c.command} ${c.args.slice(0, 2).join(" ")}`);

export const report = (h: Harness) =>
  JSON.parse(h.out()) as Record<string, unknown>;

export const kore = [
  "diff --git a/tools/kore/src/a.ts b/tools/kore/src/a.ts",
  "--- a/tools/kore/src/a.ts",
  "+++ b/tools/kore/src/a.ts",
  "@@ -1 +1 @@",
  "+x",
].join("\n");

export const manifestDiff = [
  "diff --git a/tools/kore/package.json b/tools/kore/package.json",
  "--- a/tools/kore/package.json",
  "+++ b/tools/kore/package.json",
  "@@ -14,4 +14,4 @@",
  '     "format:check": "prettier --check src",',
  '-    "test": "vitest run --coverage",',
  '+    "test": "vitest run --coverage && npm run test:budget",',
  '     "test:coverage": "vitest run --coverage",',
].join("\n");

const manifestText = (test: string) =>
  JSON.stringify(
    {
      name: "kore",
      scripts: {
        "format:check": "prettier --check src",
        test,
        "test:coverage": "vitest run --coverage",
      },
      dependencies: { yaml: "2.0.0" },
      devDependencies: { vitest: "4.0.0" },
    },
    null,
    2,
  );

export const manifestSides: ManifestSides = {
  mergeBase: "9999999aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  before: manifestText("vitest run --coverage"),
  after: manifestText("vitest run --coverage && npm run test:budget"),
};

export const apiCalls = (h: Harness) =>
  h.runner.calls
    .filter((c) => c.command === "gh" && c.args[0] === "api")
    .map((c) => [...c.args]);
