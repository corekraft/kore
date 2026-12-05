import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyAnswer } from "../decision/index.js";
import { GraphReadError, readGraphIssues } from "../plan/index.js";
import { decideOne, repoName } from "./decision-answer-decide.js";
import { lineOf } from "./decision-answer-lines.js";
import { ownerLogin } from "./poll-helpers.js";
import {
  REPO,
  close,
  harness,
  issue,
  run,
  setUpDecisions,
} from "./decision-answer-support.js";

vi.mock("../decision/index.js");
vi.mock("../ledger/index.js");
vi.mock("./poll-helpers.js", () => ({ ownerLogin: vi.fn() }));
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../plan/index.js")>()),
  readGraphIssues: vi.fn(),
}));
vi.mock("./decision-answer-decide.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./decision-answer-decide.js")>()),
  decideOne: vi.fn(),
  repoName: vi.fn(),
}));
vi.mock("./decision-answer-lines.js", () => ({
  lineOf: vi.fn(),
}));

const LINE = "the line lineOf prints for the report";

beforeEach(() => {
  setUpDecisions();
  vi.mocked(repoName).mockResolvedValue({ value: REPO });
  vi.mocked(decideOne).mockResolvedValue({
    value: { outcome: "none", reason: "no owner reply" },
  });
  vi.mocked(lineOf).mockReturnValue(LINE);
});

describe("decision answer: refusals", () => {
  it("refuses, deciding and closing nothing, when the owner login cannot be read", async () => {
    vi.mocked(ownerLogin).mockResolvedValue({
      error: "the harness config is not valid JSON",
    });
    const { ctx, err } = harness();

    expect(await run()?.run(ctx)).toBe(1);

    expect(decideOne).not.toHaveBeenCalled();
    expect(applyAnswer).not.toHaveBeenCalled();
    expect(err()).toMatch(/the harness config is not valid JSON/);
  });

  it("refuses a reply the brief does not answer: it closes nothing, prints its line on stderr, and exits 1", async () => {
    const reason =
      "The reply names option C, which is not one of #12's options (A, B): reply with one of them.";
    vi.mocked(decideOne).mockResolvedValue({
      value: { outcome: "refused", reason },
    });
    const { ctx, out, err } = harness();

    expect(await run()?.run(ctx)).toBe(1);

    expect(applyAnswer).not.toHaveBeenCalled();
    expect(lineOf).toHaveBeenCalledWith({
      issue: 12,
      outcome: "refused",
      reason,
    });
    expect(out()).toBe("");
    expect(err()).toBe(`${LINE}\n`);
  });

  it("with no owner reply on any open decision, closes nothing and says so", async () => {
    const { ctx, out } = harness();

    expect(await run()?.run(ctx)).toBe(0);

    expect(applyAnswer).not.toHaveBeenCalled();
    expect(out()).toBe(
      "No open shape:decision issue has an owner reply to act on.\n",
    );
  });

  it("stops at the first close that fails, exits 1 with its message, and leaves the later decision open", async () => {
    vi.mocked(readGraphIssues).mockResolvedValue([issue(12), issue(13)]);
    vi.mocked(decideOne).mockImplementation(
      async (_context, _repo, _graph, decision) => ({
        value: close(decision.number),
      }),
    );
    vi.mocked(applyAnswer).mockResolvedValue({
      ok: false,
      error:
        "gh issue close failed for #12: HTTP 502. Check `gh auth status`, then rerun.",
    });
    const { ctx, err } = harness();

    expect(await run()?.run(ctx)).toBe(1);

    expect(applyAnswer).toHaveBeenCalledTimes(1);
    expect(err()).toBe(
      "gh issue close failed for #12: HTTP 502. Check `gh auth status`, then rerun.\n",
    );
  });
});

describe("decision answer: failed reads close nothing", () => {
  it("exits 1 with gh's message when the repository cannot be read, and reads no graph", async () => {
    vi.mocked(repoName).mockResolvedValue({
      error: "gh repo view failed: not logged in.",
    });
    const { ctx, err } = harness();

    expect(await run()?.run(ctx)).toBe(1);

    expect(readGraphIssues).not.toHaveBeenCalled();
    expect(applyAnswer).not.toHaveBeenCalled();
    expect(err()).toBe("gh repo view failed: not logged in.\n");
  });

  it("exits 1 with the graph reader's message when it cannot read the open issues, and closes nothing", async () => {
    vi.mocked(readGraphIssues).mockRejectedValue(
      new GraphReadError(
        "gh returned an unreadable answer for the open issues; rerun the command.",
      ),
    );
    const { ctx, err } = harness();

    expect(await run()?.run(ctx)).toBe(1);

    expect(applyAnswer).not.toHaveBeenCalled();
    expect(err()).toBe(
      "gh returned an unreadable answer for the open issues; rerun the command.\n",
    );
  });

  it("exits 1 with gh's message when a decision's comments cannot be read, and closes nothing", async () => {
    vi.mocked(decideOne).mockResolvedValue({
      error: "gh issue view failed for #12: HTTP 500.",
    });
    const { ctx, err } = harness();

    expect(await run()?.run(ctx)).toBe(1);

    expect(applyAnswer).not.toHaveBeenCalled();
    expect(err()).toBe("gh issue view failed for #12: HTTP 500.\n");
  });
});
