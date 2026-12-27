import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError, trustOf, type PrView } from "../judge/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext, Runner } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import {
  briefArgs,
  endOnHc,
  terminalsFor,
  type SessionRegistry,
} from "../session/index.js";
import { reviewDeltaOn } from "./review-delta-flag.js";
import { openJudgeLedger, repoOf, reviewersOf } from "./judge-shared.js";
import { ghReviewIo, type ReviewIo } from "./review-gh.js";
import { sessionReviewPorts } from "./review-run-io.js";

vi.mock("../judge/index.js", () => {
  class ErrorStandIn extends Error {}
  return {
    JudgeError: ErrorStandIn,
    UPSTREAM_RULE: "judge-upstream-gate",
    trustOf: vi.fn(),
  };
});
vi.mock("./review-gh.js", () => ({
  ghReviewIo: vi.fn<(context: CommandContext) => Promise<ReviewIo>>(),
}));
vi.mock("./review-delta-flag.js", () => ({
  reviewDeltaOn: vi.fn<(context: CommandContext) => Promise<boolean>>(),
}));
vi.mock("./judge-shared.js", () => ({
  openJudgeLedger: vi.fn<(context: CommandContext) => Promise<Ledger>>(),
  repoOf: vi.fn<(context: CommandContext) => Promise<string>>(),
  reviewersOf:
    vi.fn<(context: CommandContext, repo: string) => Promise<string[]>>(),
}));
vi.mock("../session/index.js", () => ({
  briefArgs:
    vi.fn<
      (
        fs: unknown,
        root: string,
        name: string,
        brief: string,
      ) => Promise<string[]>
    >(),
  terminalsFor: vi.fn<(deps: unknown) => Terminals>(),
  endOnHc:
    vi.fn<
      (
        terminals: Terminals,
        registry: unknown,
        name: string,
        stderr: (text: string) => void,
      ) => Promise<{ error: string } | undefined>
    >(),
  SessionRegistry: { open: openRegistry },
}));

const openRegistry = vi.hoisted(() =>
  vi.fn<(deps: unknown) => Promise<SessionRegistry>>(),
);

const ROOT = "/repo";
const NOW = "2026-11-15T10:00:00.000Z";
const result = (stdout: string, code = 0, stderr = "") =>
  Promise.resolve({ stdout, stderr, code });

let run: ReturnType<typeof vi.fn<Runner["run"]>>;
let record: ReturnType<typeof vi.fn<Ledger["record"]>>;
let io: {
  view: ReturnType<typeof vi.fn>;
  identity: ReturnType<typeof vi.fn>;
  comment: ReturnType<typeof vi.fn>;
};
let context: CommandContext;
let stderr: ReturnType<typeof vi.fn<(text: string) => void>>;
let terminals: Terminals;
let registry: SessionRegistry;

beforeEach(() => {
  vi.resetAllMocks();
  run = vi.fn<Runner["run"]>();
  run.mockReturnValue(result(""));
  record = vi.fn<Ledger["record"]>();
  io = {
    view: vi.fn(),
    identity: vi.fn(() => Promise.resolve({})),
    comment: vi.fn(),
  };
  stderr = vi.fn<(text: string) => void>();
  terminals = {} as Terminals;
  registry = {} as SessionRegistry;
  vi.mocked(ghReviewIo).mockResolvedValue(io as unknown as ReviewIo);
  vi.mocked(openJudgeLedger).mockResolvedValue({ record } as unknown as Ledger);
  vi.mocked(terminalsFor).mockReturnValue(terminals);
  vi.mocked(briefArgs).mockResolvedValue(["--brief", "BRIEF"]);
  openRegistry.mockResolvedValue(registry);
  context = {
    deps: {
      root: () => Promise.resolve(ROOT),
      runner: { run },
      clock: { now: () => new Date(NOW) },
      stderr,
    },
  } as unknown as CommandContext;
});

describe("the review run ports start and read the Reviewer through the session tools", () => {
  it("reads and comments the PR through the review port", async () => {
    io.view.mockResolvedValue({ headSha: "h" } as PrView);
    io.comment.mockResolvedValue("URL");
    const ports = await sessionReviewPorts(context);
    expect((await ports.view(42)).headSha).toBe("h");
    expect(await ports.comment(42, "B")).toBe("URL");
    expect(io.view).toHaveBeenCalledWith(42);
    expect(io.comment).toHaveBeenCalledWith(42, "B", undefined);
  });

  it("spawns the principles-review role with its own tier and no wait, with no model flag", async () => {
    run.mockReturnValue(result(""));
    await (await sessionReviewPorts(context)).spawn("pr42-reviewer", "BRIEF");
    expect(run).toHaveBeenCalledExactlyOnceWith(
      "node",
      [
        "skills/bin/harness.mjs",
        "session",
        "spawn",
        "--role",
        "principles-review",
        "--name",
        "pr42-reviewer",
        "--brief",
        "BRIEF",
        "--no-wait",
      ],
      { cwd: ROOT },
    );
  });

  it("names the failed spawn and the fix", async () => {
    run.mockReturnValue(result("", 1, "no session"));
    await expect(
      (await sessionReviewPorts(context)).spawn("pr42-reviewer", "B"),
    ).rejects.toThrow(/session spawn.*failed: no session/s);
  });

  it("waits through session wait and returns the outcome, with no terminal", async () => {
    run.mockReturnValue(
      result(
        JSON.stringify({
          name: "n",
          paneId: "p1",
          outcome: "done",
          model: "m",
        }),
      ),
    );
    expect(
      await (await sessionReviewPorts(context)).wait("pr42-reviewer"),
    ).toEqual({ outcome: "done" });
    expect(run.mock.calls[0]?.[1]).toEqual([
      "skills/bin/harness.mjs",
      "session",
      "wait",
      "pr42-reviewer",
      "--json",
    ]);
  });
});

describe("the review run ports read a Reviewer's text only after its wait", () => {
  it("refuses to read a Reviewer's session it has not waited for", async () => {
    const ports = await sessionReviewPorts(context);

    await expect(ports.read("pr42-reviewer")).rejects.toThrow(
      /has not settled, so its text is not read/,
    );
    expect(run).not.toHaveBeenCalled();
  });
});

describe("the review run port ends the Reviewer's terminal through endOnHc", () => {
  it("ends the named session through endOnHc, with the command's stderr, and returns when it is ended", async () => {
    vi.mocked(endOnHc).mockResolvedValue("ended");

    await (await sessionReviewPorts(context)).close("pr42-reviewer");

    expect(endOnHc).toHaveBeenCalledExactlyOnceWith(
      terminals,
      registry,
      "pr42-reviewer",
      expect.any(Function),
    );
    const [, , , write] = vi.mocked(endOnHc).mock.calls[0] ?? [];
    write?.("left alone\n");
    expect(stderr).toHaveBeenCalledExactlyOnceWith("left alone\n");
    expect(run).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("refuses an endOnHc refusal with the Reviewer's name, hc's message and the fix", async () => {
    vi.mocked(endOnHc).mockResolvedValue({
      error: "The terminal for pr42-reviewer was not ended: hc is down",
    });

    await expect(
      (await sessionReviewPorts(context)).close("pr42-reviewer"),
    ).rejects.toThrow(
      /pr42-reviewer.*was not ended: hc is down\. Fix that, then rerun `harness review run`\./s,
    );
    await expect(
      (await sessionReviewPorts(context)).close("pr42-reviewer"),
    ).rejects.toThrow(JudgeError);
  });
});

describe("the review run port records its events in the ledger", () => {
  it("records a review.run event for the PR in the review stage", async () => {
    record.mockResolvedValue({ ok: true } as never);
    await (await sessionReviewPorts(context)).record(42, "posted:abc1234d");
    expect(record).toHaveBeenCalledExactlyOnceWith({
      source: "claude",
      kind: "review.run",
      occurredAt: NOW,
      number: 42,
      label: "posted:abc1234d",
      stage: "review",
    });
  });

  it("records the findings count on the event when the verdict gave one", async () => {
    record.mockResolvedValue({ ok: true } as never);
    await (await sessionReviewPorts(context)).record(42, "posted:abc1234d", 2);
    expect(record).toHaveBeenCalledExactlyOnceWith({
      source: "claude",
      kind: "review.run",
      occurredAt: NOW,
      number: 42,
      label: "posted:abc1234d",
      stage: "review",
      findings: 2,
    });
  });

  it("refuses a rejected ledger event with the reason", async () => {
    record.mockResolvedValue({ ok: false, message: "bad label" } as never);
    await expect(
      (await sessionReviewPorts(context)).record(42, "x"),
    ).rejects.toThrow(JudgeError);
  });
});

describe("the review run ports read an hc Reviewer's verdict from its wait, never a terminal read", () => {
  it("returns the summary its wait printed, and runs no terminal read through hc", async () => {
    run.mockReturnValueOnce(
      result(
        JSON.stringify({
          name: "pr42-reviewer",
          model: "m",
          outcome: "done",
          summary: "VERDICT: none",
          seq: 1,
        }),
      ),
    );
    const ports = await sessionReviewPorts(context);
    await ports.wait("pr42-reviewer");

    expect(await ports.read("pr42-reviewer")).toBe("VERDICT: none");
    expect(run).toHaveBeenCalledExactlyOnceWith(
      "node",
      ["skills/bin/harness.mjs", "session", "wait", "pr42-reviewer", "--json"],
      { cwd: ROOT },
    );
  });
});

describe("the review run port reads the review-delta flag through reviewDeltaOn", () => {
  it("answers what reviewDeltaOn answers for its context", async () => {
    vi.mocked(reviewDeltaOn).mockResolvedValue(true);
    expect(await (await sessionReviewPorts(context)).deltaOn()).toBe(true);
    expect(reviewDeltaOn).toHaveBeenCalledWith(context);
    vi.mocked(reviewDeltaOn).mockResolvedValue(false);
    expect(await (await sessionReviewPorts(context)).deltaOn()).toBe(false);
  });
});

describe("the review run port reads the listed reviewers through reviewersOf, not the session's identity", () => {
  it("answers the reviewers the judge reads for the command's repository, even when this session names none", async () => {
    vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
    vi.mocked(reviewersOf).mockResolvedValue(["junners", "app/kore-reviewer"]);
    expect(await (await sessionReviewPorts(context)).listedReviewers()).toEqual(
      ["junners", "app/kore-reviewer"],
    );
    expect(reviewersOf).toHaveBeenCalledWith(context, "corekraft/kore");
  });
});

describe("the review run port reads the trust through trustOf and prints its notice", () => {
  it("answers what trustOf answers for the command's root", async () => {
    const trust = { owner: "junners" };
    vi.mocked(trustOf).mockResolvedValue(trust);
    expect(await (await sessionReviewPorts(context)).trust()).toBe(trust);
    expect(trustOf).toHaveBeenCalledTimes(1);
  });

  it("lets a refused trust read reject with its message, so the review run refuses", async () => {
    vi.mocked(trustOf).mockRejectedValue(
      new JudgeError("No ownerLogin is set in .claude/harness.json."),
    );
    await expect((await sessionReviewPorts(context)).trust()).rejects.toThrow(
      "No ownerLogin is set in .claude/harness.json.",
    );
  });

  it("prints the notice line to stderr with one newline after it", async () => {
    (await sessionReviewPorts(context)).notice("Left out 1 comment on PR #42.");
    expect(stderr).toHaveBeenCalledExactlyOnceWith(
      "Left out 1 comment on PR #42.\n",
    );
  });
});
