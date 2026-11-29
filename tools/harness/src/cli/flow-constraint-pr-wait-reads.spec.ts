import { describe, expect, it, vi } from "vitest";
import { contextWith } from "./command-support.js";
import { listing } from "./flow-constraint-pulls.js";
import { prWaitPullsOf } from "./flow-constraint-pr-wait-reads.js";
import { parseDeclaration } from "../judge/index.js";

// The gh listing is the one side effect this reader has, and the body's declaration is another domain's public parser: both are stubbed, so these specs test only which listings the reader asks for and how it maps each pull request (ADR 0098).
vi.mock("./flow-constraint-pulls.js", () => ({ listing: vi.fn() }));
vi.mock("../judge/index.js", () => ({ parseDeclaration: vi.fn() }));

const DAY = 86_400_000;
/** A window from the 8th to the 20th of November 2026, in UTC: the first week runs to the 14th, the second to the 20th. */
const WINDOW: [number, number] = [
  Date.parse("2026-11-08T03:50:00Z"),
  Date.parse("2026-11-20T10:00:00Z"),
];
const context = () => contextWith({ runner: { run: vi.fn() } });

/** A gh pull request entry with the fields the reader reads. */
function raw(
  number: number,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    number,
    createdAt: "2026-11-09T10:00:00Z",
    body: "a body",
    ...extra,
  };
}

/** The declaration the judge reads from a body: a feature-flagged pattern, or none. */
const declared = (pattern: "feature-flagged") => ({
  ok: true as const,
  pattern,
  idea: undefined,
  expandStep: undefined,
});
const undeclared = { ok: false as const, reason: "no safety pattern" };

describe("PR wait reads: which listings it asks for (#2321)", () => {
  it("reads the open pull requests once, then the merged ones a week at a time over the window", async () => {
    vi.mocked(listing).mockResolvedValue([]);
    await prWaitPullsOf(context(), WINDOW);
    expect(listing).toHaveBeenCalledTimes(3);
    expect(listing).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      ["--state", "open"],
      expect.any(String),
    );
    expect(listing).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      ["--state", "merged", "--search", "merged:2026-11-08..2026-11-14"],
      expect.any(String),
    );
    expect(listing).toHaveBeenNthCalledWith(
      3,
      expect.anything(),
      ["--state", "merged", "--search", "merged:2026-11-15..2026-11-20"],
      expect.any(String),
    );
  });
});

describe("PR wait reads: the pull requests it maps (#2321)", () => {
  it("maps each pull request's opening, close, merge and the pattern its body declares", async () => {
    vi.mocked(listing)
      .mockResolvedValueOnce([raw(5, { body: "flag" })])
      .mockResolvedValueOnce([
        raw(7, {
          createdAt: "2026-11-09T00:00:00Z",
          closedAt: "2026-11-10T00:00:00Z",
          mergedAt: "2026-11-10T00:00:00Z",
          body: "plain",
        }),
      ])
      .mockResolvedValue([]);
    vi.mocked(parseDeclaration).mockImplementation((body) =>
      body === "flag" ? declared("feature-flagged") : undeclared,
    );
    const pulls = await prWaitPullsOf(context(), WINDOW);
    expect(pulls).toEqual([
      {
        number: 7,
        createdAt: new Date("2026-11-09T00:00:00Z"),
        closedAt: new Date("2026-11-10T00:00:00Z"),
        mergedAt: new Date("2026-11-10T00:00:00Z"),
      },
      {
        number: 5,
        createdAt: new Date("2026-11-09T10:00:00Z"),
        safetyPattern: "feature-flagged",
      },
    ]);
  });

  it("leaves out a pull request whose number or opening time gh did not print", async () => {
    vi.mocked(listing)
      .mockResolvedValueOnce([raw(5, { createdAt: undefined }), raw(6)])
      .mockResolvedValue([]);
    vi.mocked(parseDeclaration).mockReturnValue(undeclared);
    const pulls = await prWaitPullsOf(context(), WINDOW);
    expect(pulls).toEqual([expect.objectContaining({ number: 6 })]);
  });

  it("keeps a pull request once, the merged reading over an open one of the same number", async () => {
    const mergedAt = "2026-11-10T00:00:00Z";
    vi.mocked(listing)
      .mockResolvedValueOnce([raw(5)])
      .mockResolvedValueOnce([raw(5, { mergedAt })])
      .mockResolvedValue([]);
    vi.mocked(parseDeclaration).mockReturnValue(undeclared);
    const pulls = await prWaitPullsOf(context(), WINDOW);
    expect(pulls).toEqual([
      {
        number: 5,
        createdAt: new Date("2026-11-09T10:00:00Z"),
        mergedAt: new Date(mergedAt),
      },
    ]);
  });
});

describe("PR wait reads: a refusal from gh (#2321)", () => {
  it("refuses with the open listing's message, and reads no merged week", async () => {
    vi.mocked(listing).mockResolvedValueOnce("gh pr list failed: exit code 1");
    const result = await prWaitPullsOf(context(), WINDOW);
    expect(result).toEqual({ error: "gh pr list failed: exit code 1" });
    expect(listing).toHaveBeenCalledTimes(1);
  });

  it("refuses with a week's message when that week's listing is refused", async () => {
    vi.mocked(listing)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce("gh pr list returned 1000 pull requests");
    const result = await prWaitPullsOf(context(), WINDOW);
    expect(result).toEqual({
      error: "gh pr list returned 1000 pull requests",
    });
  });
});

describe("PR wait reads: the fix a refusal names (#2321)", () => {
  it("names the week and the narrower window that fixes a merged week at gh's 1000 limit", async () => {
    vi.mocked(listing).mockResolvedValue([]);
    await prWaitPullsOf(context(), WINDOW);
    const atLimit = vi.mocked(listing).mock.calls[1]?.[2];
    expect(atLimit).toContain("merged from 2026-11-08 to 2026-11-14");
    expect(atLimit).toContain("--since and --until");
    expect(atLimit).toMatch(/narrower window/);
  });
});

describe("PR wait reads: the weeks of a short window (#2321)", () => {
  it("reads one day's merges when the window is less than a day long", async () => {
    vi.mocked(listing).mockResolvedValue([]);
    await prWaitPullsOf(context(), [WINDOW[0], WINDOW[0] + DAY / 2]);
    expect(listing).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      ["--state", "merged", "--search", "merged:2026-11-08..2026-11-08"],
      expect.any(String),
    );
  });
});
