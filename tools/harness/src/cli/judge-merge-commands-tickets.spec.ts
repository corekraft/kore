import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  approvalFor,
  approvalText,
  JudgeError,
  trailOf,
  type Trail,
} from "../judge/index.js";
import {
  checkedPrecheck,
  failed,
  prNumber,
  repoOf,
  reviewersOf,
} from "./judge-shared.js";
import { ownerLoginFor } from "./judge-owner.js";
import { mergeCommands } from "./judge-merge-commands.js";
import { contextOf, REPO, reportOf, ROOT } from "./judge-command-support.js";
import { closeTickets, planTickets } from "./judge-merge-tickets.js";

vi.mock("../judge/index.js", () => ({
  mainRedGate: vi.fn(),
  UPSTREAM_RULE: "judge-upstream-gate",
  JudgeError: class extends Error {},
  summary: vi.fn(),
  requireJudge: vi.fn(),
  approvalFor: vi.fn(),
  approvalText: vi.fn(),
  trailOf: vi.fn(),
}));
vi.mock("../flow/index.js", () => ({ DEFAULT_COST: {} }));
vi.mock("../runtime/index.js", () => ({ REPOSITORY_OPTIONS: {} }));
vi.mock("./judge-owner.js", () => ({ ownerLoginFor: vi.fn() }));
vi.mock("./judge-target.js", () => ({ appModeOf: vi.fn() }));
vi.mock("./judge-send-back-commands.js", () => ({ sendBackCommand: {} }));
vi.mock("./judge-merge-release.js", () => ({
  mergeRelease: vi.fn(),
  refuseMerged: vi.fn(),
}));
vi.mock("./judge-merge-tickets.js", () => ({
  planTickets: vi.fn(),
  closeTickets: vi.fn(),
}));
vi.mock("./judge-merge-verdict.js", () => ({
  targetOf: vi.fn(async () => ({ repo: REPO, app: false })),
  verdictOf: vi.fn(async () => ({
    approval: {
      kind: "judge",
      login: "kore-judge",
      commit: "abc1234",
      at: "2026-01-02T03:00:00Z",
    },
    carries: [],
  })),
  repoHint: vi.fn(() => ""),
  carryJson: vi.fn(() => ({})),
  squashBodyOf: async () =>
    "Adds the change.\n\nSafety-pattern: feature-flagged",
  carryLines: vi.fn(() => ""),
}));
vi.mock("./judge-shared.js", () => ({
  FAILED: 1,
  checkedPrecheck: vi.fn(),
  failed: vi.fn(),
  prNumber: vi.fn(),
  record: vi.fn(),
  repoOf: vi.fn(),
  reviewersOf: vi.fn(),
}));

const TICKET_URL = "https://github.com/corekraft/kore/issues/4598";
const CLOSE_COMMAND =
  "gh issue close 4598 --repo corekraft/kore --reason completed";
const PLAN = {
  repo: REPO,
  refs: [{ repo: REPO, number: 4598 }],
  idea: undefined,
};

const JUDGE_APPROVED: Trail = {
  approvals: [
    {
      kind: "judge",
      login: "kore-judge",
      commit: "abc1234",
      at: "2026-01-02T03:00:00Z",
    },
  ],
  sendBacks: [],
};

beforeEach(() => {
  vi.mocked(trailOf).mockResolvedValue(JUDGE_APPROVED);
  vi.mocked(approvalFor).mockReturnValue({
    kind: "judge",
    login: "kore-judge",
    commit: "abc1234",
    at: "2026-01-02T03:00:00Z",
  });
  vi.mocked(approvalText).mockReturnValue(
    "the judge approval by kore-judge at 2026-01-02T03:00:00Z",
  );
  vi.mocked(ownerLoginFor).mockResolvedValue("junners");
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(repoOf).mockResolvedValue(REPO);
  vi.mocked(reviewersOf).mockResolvedValue(["bot"]);
  vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());
});

describe("harness judge merge closes the tickets the PR closes", () => {
  it("closes the tickets it planned once the squash merge lands", async () => {
    const { context, run } = contextOf("42");
    vi.mocked(planTickets).mockResolvedValue(PLAN);
    vi.mocked(closeTickets).mockResolvedValue({
      closed: [TICKET_URL],
      leftOpen: [],
      unclosed: [],
    });

    expect(await mergeCommands.merge?.run(context)).toBe(0);
    expect(planTickets).toHaveBeenCalledWith(
      context,
      ROOT,
      { repo: REPO, pr: 42, rerun: "harness judge merge 42" },
      undefined,
    );
    expect(closeTickets).toHaveBeenCalledWith(context, ROOT, PLAN);
    expect(run.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(closeTickets).mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("merges nothing when the ticket plan refuses, so no ticket is half closed", async () => {
    const { context, run } = contextOf("42");
    const refusal = new JudgeError(
      "PR #42 was not merged: an unreadable idea.",
    );
    vi.mocked(planTickets).mockRejectedValue(refusal);
    vi.mocked(failed).mockReturnValue(1);

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(run).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith(context, refusal);
  });

  it("names on stderr a ticket it could not close, with the command that closes it, and still exits 0", async () => {
    const { context, stderr } = contextOf("42");
    vi.mocked(planTickets).mockResolvedValue(PLAN);
    vi.mocked(closeTickets).mockResolvedValue({
      closed: [],
      leftOpen: [],
      unclosed: [
        {
          url: TICKET_URL,
          title: "A merge leaves it open",
          reason: "gh could not close it: denied",
          command: CLOSE_COMMAND,
        },
      ],
    });

    expect(await mergeCommands.merge?.run(context)).toBe(0);
    expect(stderr).toHaveBeenCalledWith(
      `PR #42 merged, but ticket "A merge leaves it open" (${TICKET_URL}) stayed open: gh could not close it: denied. Close it with \`${CLOSE_COMMAND}\`.\n`,
    );
  });
});

describe("harness judge merge reports the ticket outcome", () => {
  it("says on stdout which ticket it closed, and which idea ticket it left open", async () => {
    const { context, stdout } = contextOf("42");
    const IDEA_URL = "https://github.com/corekraft/kore/issues/4600";
    vi.mocked(planTickets).mockResolvedValue(PLAN);
    vi.mocked(closeTickets).mockResolvedValue({
      closed: [TICKET_URL],
      leftOpen: [
        { url: IDEA_URL, command: "harness outcome record --idea 0079" },
      ],
      unclosed: [],
    });

    await mergeCommands.merge?.run(context);
    expect(stdout).toHaveBeenCalledWith(
      expect.stringContaining(`closed: ${TICKET_URL}\n`),
    );
    expect(stdout).toHaveBeenCalledWith(
      expect.stringContaining(
        `left open: ${IDEA_URL} is an idea ticket. It closes only through its outcome: run \`harness outcome record --idea 0079\`.\n`,
      ),
    );
  });

  it("leaves the tickets out of the merge JSON while the flag is off", async () => {
    const { context, stdout } = contextOf("42", {}, true);
    vi.mocked(planTickets).mockResolvedValue(undefined);

    await mergeCommands.merge?.run(context);
    expect(stdout).toHaveBeenCalledWith(
      expect.not.stringContaining('"tickets"'),
    );
    expect(closeTickets).not.toHaveBeenCalled();
  });

  it("puts the ticket outcome into the merge JSON while the flag is on", async () => {
    const { context, stdout } = contextOf("42", {}, true);
    vi.mocked(planTickets).mockResolvedValue(PLAN);
    vi.mocked(closeTickets).mockResolvedValue({
      closed: [TICKET_URL],
      leftOpen: [],
      unclosed: [],
    });

    await mergeCommands.merge?.run(context);
    expect(stdout).toHaveBeenCalledWith(
      expect.stringContaining(
        `"tickets":{"closed":["${TICKET_URL}"],"leftOpen":[],"unclosed":[]}`,
      ),
    );
  });
});
