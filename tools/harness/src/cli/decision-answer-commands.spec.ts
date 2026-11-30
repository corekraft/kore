import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyAnswer, decideAnswer, parseBrief } from "../decision/index.js";
import { ghJson } from "../ledger/index.js";
import { readGraphIssues } from "../plan/index.js";
import { lineOf } from "./decision-answer-lines.js";
import {
  REPO,
  URL,
  close,
  harness,
  issue,
  run,
  setUpDecisions,
  stubReads,
} from "./decision-answer-support.js";

// The command is the unit: the gh reads, the graph reader, the brief parser, the decision, the close and the
// line each report is printed by are mocked, so each test asserts what the command reads and hands them, what
// it prints, and what it must not write. The text of a line is decision-answer-lines.spec.ts's. The refusals
// and failures are in decision-answer-refusals.spec.ts, the --json form in decision-answer-json.spec.ts.

vi.mock("../decision/index.js");
vi.mock("../ledger/index.js");
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../plan/index.js")>()),
  readGraphIssues: vi.fn(),
}));
vi.mock("./decision-answer-lines.js", () => ({
  lineOf: vi.fn(),
}));

const LINE = "the line lineOf prints for the report";

describe("decision answer's usage summary names every reply it acts on, with its labels", () => {
  it("names the decision:one-way-wait label a hold adds and the decision:paused label a question adds", () => {
    const summary = run()?.summary ?? "";

    expect(summary).toMatch(
      /hold makes it a one-way wait \(decision:one-way-wait\)/,
    );
    expect(summary).toMatch(/question pauses its default \(decision:paused\)/);
  });
});

beforeEach(() => {
  setUpDecisions();
  vi.mocked(lineOf).mockReturnValue(LINE);
});

describe("decision answer: what it reads", () => {
  it("reads the open issues through graph's reader over every open issue, so the unblock counter sees each dependent", async () => {
    const { ctx, runner } = harness();

    await run()?.run(ctx);

    expect(readGraphIssues).toHaveBeenCalledWith(runner, REPO, {
      kind: "open",
    });
  });

  it("reads the comments of each open shape:decision issue, and no other issue", async () => {
    vi.mocked(readGraphIssues).mockResolvedValue([
      issue(12),
      issue(15, { labels: ["plan-18"] }),
      issue(16, { state: "closed" }),
    ]);
    const { ctx } = harness();

    await run()?.run(ctx);

    expect(ghJson).toHaveBeenCalledWith(expect.anything(), "issue view", [
      "issue",
      "view",
      "12",
      "--repo",
      REPO,
      "--json",
      "comments",
    ]);
    expect(ghJson).not.toHaveBeenCalledWith(
      expect.anything(),
      "issue view",
      expect.arrayContaining(["15"]),
    );
    expect(ghJson).not.toHaveBeenCalledWith(
      expect.anything(),
      "issue view",
      expect.arrayContaining(["16"]),
    );
    expect(decideAnswer).toHaveBeenCalledTimes(1);
  });

  it("hands decideAnswer the issue, its brief, its comments, the graph and the spawn environment", async () => {
    const graph = [issue(12)];
    vi.mocked(readGraphIssues).mockResolvedValue(graph);
    stubReads({
      12: [{ body: "approve", createdAt: "2026-11-30T10:00:00Z" }],
    });
    const { ctx } = harness();

    await run()?.run(ctx);

    expect(decideAnswer).toHaveBeenCalledWith({
      issue: 12,
      state: "open",
      brief: expect.objectContaining({ recommendation: "A: Postgres" }),
      comments: [{ body: "approve", at: "2026-11-30T10:00:00Z" }],
      graph,
      env: { KORE_ROLE: "lead" },
    });
  });

  it("hands decideAnswer no brief for a decision whose body is no brief, so no reply is acted on", async () => {
    vi.mocked(parseBrief).mockReturnValue({ missing: [] });
    const { ctx } = harness();

    await run()?.run(ctx);

    expect(vi.mocked(decideAnswer).mock.calls[0]?.[0].brief).toBeUndefined();
  });
});

describe("decision answer: what it writes", () => {
  it("closes an approved decision through applyAnswer, which posts the comment and then closes", async () => {
    const approve = close(12);
    vi.mocked(decideAnswer).mockReturnValue(approve);
    const { ctx, out } = harness();

    expect(await run()?.run(ctx)).toBe(0);

    expect(applyAnswer).toHaveBeenCalledWith(
      expect.anything(),
      { repo: REPO, cwd: "/repo" },
      approve,
    );
    expect(lineOf).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: "closed",
        issue: 12,
        commentUrl: URL,
      }),
    );
    expect(out()).toBe(`${LINE}\n`);
  });

  it("with --dry-run decides and reports the comment it would post, and posts and closes nothing", async () => {
    vi.mocked(decideAnswer).mockReturnValue(close(12));
    const { ctx, runner, out } = harness({ "dry-run": true });

    expect(await run()?.run(ctx)).toBe(0);

    expect(applyAnswer).not.toHaveBeenCalled();
    expect(runner.run).not.toHaveBeenCalled();
    expect(lineOf).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: "would-close",
        issue: 12,
        comment:
          "sender: the main session (decision answer)\nAnswered: approve.",
      }),
    );
    expect(out()).toBe(`${LINE}\n`);
  });

  it("closes an issue whose answer is already on it with no new comment, so a rerun posts nothing twice", async () => {
    vi.mocked(decideAnswer).mockReturnValue(close(12, { comment: undefined }));
    vi.mocked(applyAnswer).mockResolvedValue({
      ok: true,
      commentUrl: undefined,
    });
    const { ctx, out } = harness();

    expect(await run()?.run(ctx)).toBe(0);

    expect(applyAnswer).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ comment: undefined }),
    );
    expect(lineOf).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: "closed",
        issue: 12,
        commentUrl: null,
      }),
    );
    expect(out()).toBe(`${LINE}\n`);
  });
});

describe("decision answer: what it reports for a reply it does not act on", () => {
  it("reports a reply that is not approve or an option as not handled, and closes nothing", async () => {
    const message =
      "Not handled yet: the owner's hold reply on #12 closes nothing; only approve and option <X> close a decision.";
    vi.mocked(decideAnswer).mockReturnValue({
      outcome: "not-handled",
      issue: 12,
      message,
    });
    const { ctx, out } = harness();

    expect(await run()?.run(ctx)).toBe(0);

    expect(applyAnswer).not.toHaveBeenCalled();
    expect(lineOf).toHaveBeenCalledWith({
      issue: 12,
      outcome: "not-handled",
      message,
    });
    expect(out()).toBe(`${LINE}\n`);
  });
});
