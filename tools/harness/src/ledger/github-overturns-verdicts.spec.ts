// The overturns pass also returns the advisor's evidence verdicts (#2406): the decided issues'
// comments it already lists carry them, so they cost no second listing.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { pages } from "./github-gh.js";
import { readSender } from "../sender/index.js";
import { fromOverturns } from "./github-overturns.js";
import { verdictEvents } from "./github-verdicts.js";

// Factories, not automocks: an automock loads the real module, which the budget charges to each test.
vi.mock("./github-gh.js", () => ({
  when: (value: unknown) => (typeof value === "string" ? value : undefined),
  pages: vi.fn(),
}));
vi.mock("./github-owner-actions.js", () => ({
  APPROVED_MARKER: "<!-- harness:auto-approved -->",
  REFUSED_MARKER: "<!-- harness:left-for-person -->",
}));
vi.mock("../sender/index.js", () => ({ readSender: vi.fn() }));
vi.mock("./github-verdicts.js", () => ({ verdictEvents: vi.fn() }));

const LISTED = [{ id: 1, body: "verdict", created_at: "2026-11-29T23:29Z" }];
const VERDICT = {
  id: "github:evidence.verdict:1",
  source: "github",
  kind: "evidence.verdict",
  occurredAt: "2026-11-29T23:29Z",
  number: 2397,
  head: "995ea18e",
  label: "false",
} as const;

beforeEach(() => {
  vi.mocked(pages).mockResolvedValue(LISTED);
  vi.mocked(verdictEvents).mockReturnValue([VERDICT]);
});

describe("fromOverturns: the advisor's evidence verdicts on the decided issues", () => {
  it("returns the verdicts each decided issue's comments record, read from the same listing", async () => {
    const lap = await fromOverturns(
      {} as Runner,
      "corekraft/kore",
      "junners",
      [2212],
    );

    expect(verdictEvents).toHaveBeenCalledWith(LISTED);
    expect(pages).toHaveBeenCalledTimes(1);
    expect(lap).toEqual({ events: [VERDICT] });
  });

  it("returns the verdicts beside the overturns, so neither replaces the other", async () => {
    vi.mocked(readSender).mockImplementation((body) =>
      body === "verdict"
        ? {
            command: "decision make",
            session: { role: "advisor", name: "issue-2212-verdicts" },
          }
        : undefined,
    );
    vi.mocked(pages).mockResolvedValue([
      ...LISTED,
      {
        id: 2,
        body: "owner reply",
        created_at: "2026-11-30T00:00Z",
        user: { login: "junners" },
      },
    ]);

    const lap = await fromOverturns(
      {} as Runner,
      "corekraft/kore",
      "junners",
      [2212],
    );

    expect(lap).toEqual({
      events: [
        expect.objectContaining({ id: "github:advisor.overturned:2" }),
        VERDICT,
      ],
    });
  });
});
