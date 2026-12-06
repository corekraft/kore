import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { originOf } from "./judge-target.js";
import { reviewersOf } from "./judge-shared.js";
import { bdPriorities } from "./queue-bd.js";
import { queueMergeHelp } from "./queue-merge-help.js";
import { queueMergeCommand as queueMerge } from "./queue-merge.js";
import { readMergeQueue } from "./queue-merge-read.js";
import {
  graphOf,
  openIssues,
  productsOf,
  rankingOf,
} from "./queue-lanes-ready.js";

vi.mock("./judge-target.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-target.js")>()),
  originOf: vi.fn(),
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  reviewersOf: vi.fn(),
}));
vi.mock("./queue-lanes-ready.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./queue-lanes-ready.js")>()),
  openIssues: vi.fn(),
  graphOf: vi.fn(),
  productsOf: vi.fn(),
  rankingOf: vi.fn(),
}));
vi.mock("./queue-bd.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./queue-bd.js")>()),
  bdPriorities: vi.fn(),
}));

const REPO = "corekraft/undercurrent";
const PLATFORM = "corekraft/kore";
const OLD = "b".repeat(40);
const APPROVED_HEAD = "a".repeat(40);
const GREEN_HEAD = "c".repeat(40);
const BEHIND_HEAD = "d".repeat(40);

const CHECK_JOB = {
  name: "check",
  status: "COMPLETED",
  conclusion: "SUCCESS",
  detailsUrl: "https://github.com/corekraft/undercurrent/actions/runs/11",
  startedAt: "2026-12-05T09:30:00Z",
};

const REVIEW_COMMENT = {
  body: "principles-review: No violations.",
  author: { login: "junners" },
  createdAt: "2026-12-05T10:00:00Z",
};

const view = (headRefOid: string, comments: unknown[] = []) => ({
  baseRefOid: OLD,
  body: "",
  comments,
  commits: [{ committedDate: "2026-12-05T09:00:00Z" }],
  headRefOid,
  statusCheckRollup: [CHECK_JOB],
});

interface Fixture {
  readonly pulls: unknown[];
  readonly views: Record<number, unknown>;
  readonly fullWorkflow: boolean;
}

const FIXTURE: Fixture = {
  pulls: [
    {
      number: 7,
      headRefOid: APPROVED_HEAD,
      mergeStateStatus: "CLEAN",
      body: "Summary.\n\nRefs corekraft/kore#12\n",
      reviews: [{ state: "APPROVED", commit: { oid: APPROVED_HEAD } }],
    },
    {
      number: 8,
      headRefOid: GREEN_HEAD,
      mergeStateStatus: "CLEAN",
      body: "Summary.\n\nRefs #12\n",
      reviews: [],
    },
  ],
  views: {
    7: view(APPROVED_HEAD),
    8: view(GREEN_HEAD, [REVIEW_COMMENT]),
  },
  fullWorkflow: true,
};

const ok = (stdout: string) => ({ code: 0, stdout, stderr: "" });
const failed = (stderr: string) => ({ code: 1, stdout: "", stderr });

function answer(args: readonly string[], fixture: Fixture) {
  const [command, action] = args;
  if (command === "pr" && action === "list") {
    return ok(JSON.stringify(fixture.pulls));
  }
  if (command === "pr" && action === "view") {
    return ok(JSON.stringify(fixture.views[Number(args[2])]));
  }
  if (command === "api" && args[1]?.endsWith("/workflows/full.yml")) {
    return fixture.fullWorkflow ? ok("{}") : failed("gh: Not Found (HTTP 404)");
  }
  if (command === "run" && action === "list") {
    return ok("[]");
  }
  return failed(`unexpected gh call: ${args.join(" ")}`);
}

function setup(
  options: Record<string, string | boolean> = {},
  fixture: Fixture = FIXTURE,
) {
  const base = fakeContext({ options });
  const run = vi.fn<Runner["run"]>((_command, args) =>
    Promise.resolve(answer(args, fixture)),
  );
  const context: CommandContext = {
    ...base.context,
    deps: { ...base.deps, runner: { run } },
  };
  return { context, run, out: base.out, err: base.err };
}

const callsOf = (run: ReturnType<typeof setup>["run"]) =>
  run.mock.calls.map(([, args]) => args);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(originOf).mockResolvedValue(PLATFORM);
  vi.mocked(reviewersOf).mockResolvedValue(["junners"]);
  vi.mocked(openIssues).mockResolvedValue([]);
  vi.mocked(graphOf).mockReturnValue({ nodes: new Map(), edges: [] });
  vi.mocked(productsOf).mockReturnValue(new Map());
  vi.mocked(rankingOf).mockResolvedValue(null);
  vi.mocked(bdPriorities).mockResolvedValue(new Map());
});

describe("queue merge --dry-run --repo plans a named app repository", () => {
  it("lists the open pull requests of the named repository, with the step each gets", async () => {
    const { context, out, run } = setup({ repo: REPO, "dry-run": true });
    expect(await queueMerge.run(context)).toBe(0);
    expect(out()).toContain("#7 land:");
    expect(out()).toContain("#8 dispatch-full:");
    expect(callsOf(run)).toContainEqual(
      expect.arrayContaining(["pr", "list", "--repo", REPO]),
    );
  });

  it("makes no gh repo view call and reads no commit status", async () => {
    const { context, run } = setup({ repo: REPO, "dry-run": true });
    await queueMerge.run(context);
    const calls = callsOf(run);
    expect(calls.some((args) => args[0] === "repo")).toBe(false);
    expect(
      calls.some((args) => args.some((arg) => arg.includes("/status"))),
    ).toBe(false);
  });

  it("is ready except coverage for an unapproved head with green CI, a passing review and no full run", async () => {
    const { context, out } = setup({ repo: REPO, "dry-run": true });
    await queueMerge.run(context);
    expect(out()).toContain("#8 dispatch-full:");
  });

  it("plans no dispatch when full.yml is absent from the default branch, because coverage takes the check job", async () => {
    const { context, out } = setup(
      { repo: REPO, "dry-run": true },
      { ...FIXTURE, fullWorkflow: false },
    );
    await queueMerge.run(context);
    expect(out()).not.toContain("dispatch-full");
    expect(out()).toContain("#8 skip: not approved");
  });

  it("dispatches nothing and changes nothing in the dry run", async () => {
    const { context, run } = setup({ repo: REPO, "dry-run": true });
    await queueMerge.run(context);
    const writes = callsOf(run).filter(
      (args) =>
        (args[0] === "pr" && args[1] !== "list" && args[1] !== "view") ||
        args[0] === "workflow",
    );
    expect(writes).toEqual([]);
  });
});

describe("readMergeQueue in app mode", () => {
  const app = { app: true as const, platform: PLATFORM };

  it("reads a kore issue from a Refs corekraft/kore#<n> line", async () => {
    const { context } = setup({ repo: REPO, "dry-run": true });
    const input = await readMergeQueue(context, "/repo", REPO, app);
    expect(input.prs.find((pr) => pr.number === 7)?.issue).toBe(12);
  });

  it("ignores a bare Refs #<n> line in an app pull request", async () => {
    const { context } = setup({ repo: REPO, "dry-run": true });
    const input = await readMergeQueue(context, "/repo", REPO, app);
    expect(input.prs.find((pr) => pr.number === 8)?.issue).toBeUndefined();
  });

  it("counts an approved head as having evidence, even when it is behind main", async () => {
    const behind = {
      ...FIXTURE,
      pulls: [
        {
          number: 9,
          headRefOid: BEHIND_HEAD,
          mergeStateStatus: "BEHIND",
          body: "Refs corekraft/kore#12",
          reviews: [{ state: "APPROVED", commit: { oid: BEHIND_HEAD } }],
        },
      ],
      views: {},
    };
    const { context, run } = setup({ repo: REPO }, behind);
    const [pr] = (await readMergeQueue(context, "/repo", REPO, app)).prs;
    expect(pr).toMatchObject({
      approved: true,
      behindMain: true,
      evidenceHead: BEHIND_HEAD,
    });
    expect(
      callsOf(run).some((args) => args.some((arg) => arg.includes("/status"))),
    ).toBe(false);
  });

  it("reads the kore issues from the platform repository, not the named one", async () => {
    const { context } = setup({ repo: REPO, "dry-run": true });
    await readMergeQueue(context, "/repo", REPO, app);
    expect(openIssues).toHaveBeenCalledWith(context, "/repo", PLATFORM);
  });
});

describe("queue merge --repo without --dry-run", () => {
  it("refuses with exit code 1 and names the --dry-run fix, before any gh call", async () => {
    const { context, run, err } = setup({ repo: REPO });
    expect(await queueMerge.run(context)).toBe(1);
    expect(err()).toContain("--dry-run");
    expect(run).not.toHaveBeenCalled();
  });
});

describe("queue merge help lists --repo", () => {
  it("names the flag and says that it needs --dry-run", () => {
    const text = queueMergeHelp.flags["repo"] ?? "";
    expect(text).toContain("--dry-run");
  });
});
