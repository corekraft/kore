import { describe, expect, it, vi } from "vitest";
import { contextWith } from "./command-support.js";
import { lineOf, type Reported } from "./decision-answer-lines.js";
import { printApprovals, type Approval } from "./decision-approve-all-print.js";

// The printer is the unit: lineOf, which prints each answer's line, is mocked, and the context is a fake whose output
// is captured. What it must print: one JSON object under --json and nothing else, a header per resolved approve all,
// a refused answer on stderr, and an unresolved approve all's next step on stderr with no header.

vi.mock("./decision-answer-lines.js", () => ({ lineOf: vi.fn() }));

const AT = "2026-11-29T04:00:00Z";

const LABELLED: Reported = {
  issue: 2254,
  outcome: "labelled",
  message: "Would label #2254",
  add: [],
  remove: [],
  commentUrl: null,
};

const REFUSED: Reported = {
  issue: 2254,
  outcome: "refused",
  reason: "its latest answer is not an approve",
};

/** A printing context over fakes, its stdout and stderr captured. */
function printing(json: boolean) {
  const out: string[] = [];
  const err: string[] = [];
  const ctx = contextWith(
    {
      stdout: (text: string) => out.push(text),
      stderr: (text: string) => err.push(text),
    },
    {},
    json,
  );
  return { ctx, out: () => out.join(""), err: () => err.join("") };
}

/** A resolved approve all that listed #2254 and #2270, skipped #2270 as no longer open, and has one answer. */
function resolved(answers: readonly Reported[] = []): Approval {
  return {
    at: AT,
    listed: [2254, 2270],
    closed: [2270],
    skipped: 0,
    answers,
    unresolved: null,
  };
}

describe("decision approve-all prints under --json as one object and nothing else", () => {
  it("prints dryRun and each approve all, with its time, listed, closed and answers, on stdout alone", () => {
    const { ctx, out, err } = printing(true);
    const approval = resolved([LABELLED]);

    printApprovals(ctx, false, [approval]);

    expect(JSON.parse(out())).toEqual({
      dryRun: false,
      approvals: [approval],
    });
    expect(err()).toBe("");
  });

  it("keeps an unresolved approve all in the object, so its next step is printed with the rest", () => {
    const { ctx, out, err } = printing(true);
    const unresolved: Approval = {
      at: AT,
      listed: [],
      closed: [],
      skipped: 0,
      answers: [],
      unresolved: "post a fresh approve all",
    };

    printApprovals(ctx, true, [unresolved]);

    expect(JSON.parse(out())).toEqual({
      dryRun: true,
      approvals: [unresolved],
    });
    expect(err()).toBe("");
  });
});

describe("decision approve-all prints a header per approve all and a line per answer", () => {
  it("says there is no untagged approve all to act on when there are none", () => {
    const { ctx, out } = printing(false);

    printApprovals(ctx, false, []);

    expect(out()).toBe("No untagged approve all on #1923 to act on.\n");
  });

  it("prints the header with the listed and skipped decisions, then each answer's line on stdout", () => {
    vi.mocked(lineOf).mockReturnValue("the line lineOf prints");
    const { ctx, out, err } = printing(false);

    printApprovals(ctx, false, [resolved([LABELLED])]);

    expect(out()).toBe(
      `Approve all at ${AT}: listed #2254, #2270; no longer open, skipped #2270.\nthe line lineOf prints\n`,
    );
    expect(err()).toBe("");
  });

  it("prints a refused answer on stderr, not stdout", () => {
    vi.mocked(lineOf).mockReturnValue("the refused line");
    const { ctx, out, err } = printing(false);

    printApprovals(ctx, false, [resolved([REFUSED])]);

    expect(err()).toBe("the refused line\n");
    expect(out()).not.toMatch(/the refused line/);
  });

  it("writes an unresolved approve all's next step on stderr with no header, and goes on to the next one", () => {
    vi.mocked(lineOf).mockReturnValue("the line lineOf prints");
    const { ctx, out, err } = printing(false);
    const unresolved: Approval = {
      at: AT,
      listed: [],
      closed: [],
      skipped: 0,
      answers: [],
      unresolved: "post a fresh approve all on #1923",
    };

    printApprovals(ctx, false, [unresolved, resolved()]);

    expect(err()).toBe("post a fresh approve all on #1923\n");
    expect(out()).toMatch(/^Approve all at /);
    expect(out()).not.toMatch(/post a fresh approve all/);
  });
});
