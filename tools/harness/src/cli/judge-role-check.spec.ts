import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  approvalText,
  hasJudgeApproval,
  hasSentBack,
  mainRedGate,
  readPr,
  recordSendBackEvent,
} from "../judge/index.js";
import type { ProcessTable } from "../runtime/index.js";
import { overlay, testHarness } from "../testing/index.js";
import { assertLightJudge } from "./judge-approve-light.js";
import { approveCommands } from "./judge-approve-command.js";
import {
  contextOf,
  prView,
  REPO,
  reportOf,
  ROOT,
} from "./judge-command-support.js";
import { mergeCommands } from "./judge-merge-commands.js";
import { mergeRelease } from "./judge-merge-release.js";
import { targetOf, verdictOf } from "./judge-merge-verdict.js";
import {
  checkedPrecheck,
  openJudgeLedger,
  prNumber,
  repoOf,
  reviewersOf,
} from "./judge-shared.js";
import { repoName } from "./queue-gh.js";
import { runFullSuites } from "./queue-merge-full.js";
import { land } from "./queue-merge-land.js";
import { readMergeQueue } from "./queue-merge-read.js";
import { queueMergeCommand } from "./queue-merge.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));
vi.mock("./judge-approve-light.js", () => ({ assertLightJudge: vi.fn() }));
vi.mock("./judge-owner.js", () => ({
  ownerLoginFor: vi.fn(async () => "junners"),
}));
vi.mock("./judge-target.js", () => ({ appModeOf: vi.fn(async () => false) }));
vi.mock("./judge-verdict.js", () => ({
  trailFor: vi.fn(async () => ({ approvals: [], sendBacks: [] })),
  carryLines: vi.fn(() => ""),
  carryJson: vi.fn(() => ({})),
}));
vi.mock("./judge-merge-verdict.js", () => ({
  targetOf: vi.fn(),
  verdictOf: vi.fn(),
  repoHint: vi.fn(() => ""),
  carryLines: vi.fn(() => ""),
  carryJson: vi.fn(() => ({})),
  squashBodyOf: vi.fn(async () => "body"),
}));
vi.mock("./judge-merge-release.js", () => ({
  mergeRelease: vi.fn(),
  refuseMerged: vi.fn(),
}));
vi.mock("./judge-merge-tickets.js", () => ({
  planTickets: vi.fn(),
  closeTickets: vi.fn(),
}));
vi.mock("./queue-merge-full.js", () => ({
  dispatchFull: vi.fn(),
  plannedHeadCurrent: vi.fn(),
  runFullSuites: vi.fn(async () => ({ ok: true })),
}));
vi.mock("./queue-merge-read.js", () => ({ readMergeQueue: vi.fn() }));
vi.mock("./queue-gh.js", () => ({ repoName: vi.fn() }));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  checkedPrecheck: vi.fn(),
  openJudgeLedger: vi.fn(),
  prNumber: vi.fn(),
  record: vi.fn(),
  repoOf: vi.fn(),
  reviewersOf: vi.fn(),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  summary: vi.fn(),
  approvalText: vi.fn(),
  mainRedGate: vi.fn(),
  authoredOf: vi.fn(async () => ({ reviews: [], comments: [] })),
  carriedTrailOf: vi.fn(async () => ({ approvals: [], sendBacks: [] })),
  hasJudgeApproval: vi.fn(),
  hasSentBack: vi.fn(),
  readPr: vi.fn(),
  recordSendBackEvent: vi.fn(),
}));

const VIEW = JSON.stringify({
  author: { login: "app/kore-writer" },
  headRefOid: "abc1234",
});

function processes(role: string | undefined): ProcessTable {
  return {
    pid: 2,
    entry: async (pid) =>
      pid === 2
        ? { parent: role === undefined ? 0 : 3, name: "node", program: "n" }
        : { parent: 0, name: "claude", program: "claude" },
    startValues: async () =>
      new Map([
        ["KORE_ROLE", role ?? ""],
        ["KORE_AGENT", "s"],
      ]),
  };
}

const LAUNCH = {
  schema: 1,
  id: "launch-1",
  recordedAt: "2026-01-02T03:04:05.000Z",
  source: "terminal",
  kind: "session.launch",
  occurredAt: "2026-01-02T03:04:05.000Z",
  pane: "p1",
  agent: "s",
  role: "judge",
  tier: "claude-sonnet-5-6",
};

function session(role: string | undefined, options = {}) {
  const { deps } = testHarness({
    files: {
      "/repo/.git/HEAD": "ref",
      "/repo/infra/environments/local/environment.yaml": overlay({
        "judge-role-check": true,
      }),
      "/repo/.kore/state/ledger.jsonl": `${JSON.stringify({ ...LAUNCH, role: role ?? "judge" })}\n`,
    },
  });
  const made = contextOf("42", options, false, {
    fs: deps.fs,
    processes: processes(role),
    ids: { next: () => "id-1" },
    bundleUrl: "file:///repo/skills/bin/harness.mjs",
  });
  made.run.mockImplementation(async (_command, args: string[]) => ({
    code: 0,
    stdout: args[0] === "api" ? "kore-judge\n" : VIEW,
    stderr: "",
  }));
  return made;
}

const writes = (run: ReturnType<typeof session>["run"]) =>
  run.mock.calls.filter(
    ([command, args]) =>
      command === "gh" &&
      ["merge", "review", "comment", "update-branch"].includes(String(args[1])),
  );

beforeEach(() => {
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(reviewersOf).mockResolvedValue(["bot"]);
  vi.mocked(repoOf).mockResolvedValue(REPO);
  vi.mocked(targetOf).mockResolvedValue({ repo: REPO, app: false });
  vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());
  vi.mocked(verdictOf).mockResolvedValue({
    approval: { kind: "judge", login: "j", commit: "abc1234", at: "now" },
    carries: [],
  });
  vi.mocked(approvalText).mockReturnValue("the approval");
  vi.mocked(mainRedGate).mockResolvedValue(undefined);
  vi.mocked(hasJudgeApproval).mockReturnValue(false);
  vi.mocked(hasSentBack).mockReturnValue(false);
  vi.mocked(readPr).mockResolvedValue(prView());
  vi.mocked(openJudgeLedger).mockResolvedValue({} as never);
  vi.mocked(assertLightJudge).mockReturnValue(undefined);
  vi.mocked(repoName).mockResolvedValue(REPO);
  vi.mocked(readMergeQueue).mockResolvedValue({
    prs: [
      {
        number: 42,
        head: "abc1234",
        approved: true,
        behindMain: false,
        evidenceHead: "abc1234",
        issue: 1,
        readyExceptCoverage: false,
        fullRunInFlight: false,
      },
    ],
    priorities: new Map(),
    ranked: false,
  });
  vi.mocked(runFullSuites).mockClear();
  vi.mocked(readMergeQueue).mockClear();
});

const SEND_BACK = { reason: "red", category: "other" };

const COMMANDS = [
  ["judge merge", mergeCommands["merge"], {}, "merge"],
  ["judge approve", approveCommands["approve"], {}, "approve"],
  ["judge send-back", mergeCommands["send-back"], SEND_BACK, "send back"],
] as const;

describe("the judge commands check the role of their session", () => {
  it.each(COMMANDS)(
    "%s refuses a writer session and writes nothing",
    async (_name, command, options, act) => {
      const { context, run, stderr } = session("writer", options);

      expect(await command?.run(context)).toBe(1);
      expect(stderr.mock.calls.join()).toContain(`Not allowed to ${act}`);
      expect(writes(run)).toEqual([]);
      expect(recordSendBackEvent).not.toHaveBeenCalled();
    },
  );

  it.each(COMMANDS)(
    "%s writes for a judge session",
    async (_name, command, options) => {
      const { context, run } = session("judge", options);

      expect(await command?.run(context)).toBe(0);
      expect(writes(run)).toHaveLength(1);
    },
  );

  it("refuses a release merge before anything is changed", async () => {
    vi.mocked(checkedPrecheck).mockResolvedValue(
      reportOf({ releaseProof: { ok: true } as never }),
    );
    const { context } = session("writer");

    expect(await mergeCommands["merge"]?.run(context)).toBe(1);
    expect(mergeRelease).not.toHaveBeenCalled();
  });

  it.each(COMMANDS)(
    "%s refuses a product-lead session and writes nothing",
    async (_name, command, options, act) => {
      const { context, run, stderr } = session("product-lead", options);

      expect(await command?.run(context)).toBe(1);
      expect(stderr.mock.calls.join()).toContain(`Not allowed to ${act}`);
      expect(writes(run)).toEqual([]);
    },
  );

  it("takes the act of judge merge from no option", async () => {
    const { context, run, stderr } = session("product-lead", {
      act: "land",
      land: true,
    });

    expect(await mergeCommands["merge"]?.run(context)).toBe(1);
    expect(stderr.mock.calls.join()).toContain("Not allowed to merge");
    expect(writes(run)).toEqual([]);
  });

  it("refuses the landing itself for another role", async () => {
    const { context, run } = session("lead");

    const landed = await land(
      { context, root: ROOT, repo: REPO, named: undefined },
      42,
      "abc1234",
    );

    expect(landed).toEqual({
      ok: false,
      error: expect.stringContaining('the wrong role, "lead"'),
    });
    expect(writes(run)).toEqual([]);
  });

  it("sends back from a process with no claude above", async () => {
    const { context, run } = session(undefined, SEND_BACK);

    expect(await mergeCommands["send-back"]?.run(context)).toBe(0);
    expect(writes(run)).toHaveLength(1);
  });
});

describe("the judge commands say why they cannot read their session", () => {
  it.each(COMMANDS)(
    "%s refuses with the cause when a process cannot be read",
    async (_name, command, options) => {
      const { context, run, stderr } = session("judge", options);
      (context.deps.processes as ProcessTable).entry = () =>
        Promise.reject(new Error("Reading /proc/3/status failed: EMFILE."));

      expect(await command?.run(context)).toBe(1);
      expect(stderr.mock.calls.join()).toContain("EMFILE");
      expect(writes(run)).toEqual([]);
    },
  );
});

describe("queue merge lands only for the product lead", () => {
  it("lands for a product-lead session", async () => {
    const { context, run } = session("product-lead");

    expect(await queueMergeCommand.run(context)).toBe(0);
    expect(writes(run).map(([, args]) => args[1])).toEqual(["merge"]);
  });

  it.each([
    ["a writer", "writer"],
    ["a judge", "judge"],
    ["a session with no role", ""],
    ["a command with no claude process", undefined],
  ])("refuses %s before it reads or writes anything", async (_case, role) => {
    const { context, run, stderr } = session(role);

    expect(await queueMergeCommand.run(context)).toBe(1);
    expect(stderr.mock.calls.join()).toContain(
      "Only a session with the role product-lead may",
    );
    expect(writes(run)).toEqual([]);
    expect(readMergeQueue).not.toHaveBeenCalled();
    expect(runFullSuites).not.toHaveBeenCalled();
  });

  it("plans a dry run for any session", async () => {
    const { context, run } = session("writer", { "dry-run": true });

    expect(await queueMergeCommand.run(context)).toBe(0);
    expect(writes(run)).toEqual([]);
  });
});
