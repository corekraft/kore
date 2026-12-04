import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyAnswer,
  decisionBriefDedupeOn,
  decisionFreeTextReadbackOn,
  decisionTwoWayCheckOn,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import { readGraphIssues } from "../plan/index.js";
import { openLedger } from "./ledger-commands.js";
import { decideOne, repoName } from "./decision-answer-decide.js";
import { lineOf } from "./decision-answer-lines.js";
import {
  REPO,
  URL,
  close,
  harness,
  issue,
  run,
  setUpDecisions,
} from "./decision-answer-support.js";

vi.mock("../decision/index.js");
vi.mock("../ledger/index.js");
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../plan/index.js")>()),
  readGraphIssues: vi.fn(),
}));
vi.mock("./decision-answer-decide.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./decision-answer-decide.js")>()),
  decideOne: vi.fn(),
  repoName: vi.fn(),
}));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./decision-answer-lines.js", () => ({
  lineOf: vi.fn(),
}));
vi.mock("./decision-answer-spawned.js", () => ({
  spawnedOf: vi.fn(),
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

  it("names the flag a free-text reply's researcher needs, the researcher it starts, and that a rerun starts no second one", () => {
    const summary = run()?.summary ?? "";

    expect(summary).toMatch(
      /with decision-free-text-readback on, free text with no reading starts one researcher/,
    );
    expect(summary).toMatch(/a rerun starts no second one, open or closed/);
  });
});

beforeEach(() => {
  setUpDecisions();
  vi.mocked(repoName).mockResolvedValue({ value: REPO });
  vi.mocked(decideOne).mockResolvedValue({
    value: { outcome: "none", reason: "no owner reply" },
  });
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

  it("hands decideOne each open shape:decision issue, and no other, with the open graph", async () => {
    const graph = [
      issue(12),
      issue(15, { labels: ["plan-18"] }),
      issue(16, { state: "closed" }),
    ];
    vi.mocked(readGraphIssues).mockResolvedValue(graph);
    const { ctx } = harness();

    await run()?.run(ctx);

    expect(decideOne).toHaveBeenCalledTimes(1);
    expect(decideOne).toHaveBeenCalledWith(
      expect.anything(),
      REPO,
      graph,
      issue(12),
      { twoWayOn: false, readingOn: false },
    );
  });
});

describe("decision answer: what it writes", () => {
  it("closes an approved decision through applyAnswer, which posts the comment and then closes", async () => {
    const approve = close(12);
    vi.mocked(decideOne).mockResolvedValue({ value: approve });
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
    vi.mocked(decideOne).mockResolvedValue({ value: close(12) });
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
    vi.mocked(decideOne).mockResolvedValue({
      value: close(12, { comment: undefined }),
    });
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
    vi.mocked(decideOne).mockResolvedValue({
      value: { outcome: "not-handled", issue: 12, message },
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

describe("decision answer: the two-way flag it hands decideOne (#2259)", () => {
  it("reads the two-way check flag from the local overlay under the checkout's root", async () => {
    const { ctx, fs } = harness();

    await run()?.run(ctx);

    expect(decisionTwoWayCheckOn).toHaveBeenCalledWith(fs, "/repo");
  });

  it("hands decideOne the flag the overlay gives, so the decision's route is read with it", async () => {
    vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(true);
    const { ctx } = harness();

    await run()?.run(ctx);

    expect(decideOne).toHaveBeenCalledWith(
      expect.anything(),
      REPO,
      expect.anything(),
      expect.objectContaining({ number: 12 }),
      { twoWayOn: true, readingOn: false },
    );
  });

  it("reads the free-text readback flag from the local overlay under the checkout's root, and hands it to decideOne as readingOn", async () => {
    vi.mocked(decisionFreeTextReadbackOn).mockResolvedValue(true);
    const { ctx, fs } = harness();

    await run()?.run(ctx);

    expect(decisionFreeTextReadbackOn).toHaveBeenCalledWith(fs, "/repo");
    expect(decideOne).toHaveBeenCalledWith(
      expect.anything(),
      REPO,
      expect.anything(),
      expect.objectContaining({ number: 12 }),
      { twoWayOn: false, readingOn: true },
    );
  });

  it("refuses with the overlay's message and exit 1, deciding nothing, when the readback flag is malformed", async () => {
    vi.mocked(decisionFreeTextReadbackOn).mockRejectedValue(
      new FlagError("the local overlay is malformed"),
    );
    const { ctx, err } = harness();

    expect(await run()?.run(ctx)).toBe(1);

    expect(err()).toBe("the local overlay is malformed\n");
    expect(decideOne).not.toHaveBeenCalled();
    expect(applyAnswer).not.toHaveBeenCalled();
  });

  it("refuses with the overlay's message and exit 1, deciding and writing nothing, when the flag cannot be read", async () => {
    vi.mocked(decisionTwoWayCheckOn).mockRejectedValue(
      new FlagError("the local overlay is malformed"),
    );
    const { ctx, err } = harness();

    expect(await run()?.run(ctx)).toBe(1);

    expect(err()).toBe("the local overlay is malformed\n");
    expect(decideOne).not.toHaveBeenCalled();
    expect(applyAnswer).not.toHaveBeenCalled();
  });
});

describe("decision answer with decision-brief-dedupe", () => {
  const LEDGER = { list: vi.fn() };

  beforeEach(() => {
    vi.mocked(decideOne).mockResolvedValue({
      value: { outcome: "none", reason: "no reply" },
    });
  });

  it("decides with the ledger's chains with the flag on", async () => {
    vi.mocked(decisionBriefDedupeOn).mockResolvedValue(true);
    vi.mocked(openLedger).mockResolvedValue({ ledger: LEDGER } as never);

    await run()?.run(harness().ctx);

    expect(vi.mocked(decideOne).mock.calls[0]?.[4]).toHaveProperty(
      "chains",
      LEDGER,
    );
  });

  it("stops when the ledger cannot be opened", async () => {
    vi.mocked(decisionBriefDedupeOn).mockResolvedValue(true);
    vi.mocked(openLedger).mockResolvedValue({ error: "no ledger" });
    const { ctx, err } = harness();

    expect(await run()?.run(ctx)).toBe(1);
    expect(err()).toContain("no ledger");
    expect(decideOne).not.toHaveBeenCalled();
  });

  it("opens no ledger with the flag off", async () => {
    await run()?.run(harness().ctx);

    expect(openLedger).not.toHaveBeenCalled();
    expect(vi.mocked(decideOne).mock.calls[0]?.[4]).not.toHaveProperty(
      "chains",
    );
  });
});
