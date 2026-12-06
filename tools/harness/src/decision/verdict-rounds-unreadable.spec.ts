import { beforeEach, describe, expect, it, vi } from "vitest";
import { unreadableVerdicts } from "./two-way-check.js";
import { unreadableAlong, type RoundPorts } from "./verdict-rounds.js";

vi.mock("./decision.js", () => ({ DecisionError: class extends Error {} }));
vi.mock("./markers.js", () => ({ parseVerdict: vi.fn() }));
vi.mock("./two-way-check.js", () => ({ unreadableVerdicts: vi.fn() }));

const UNREADABLE = (brief: number) => `UNREADABLE ${brief}`;

function portsOver(
  supersedes: Record<number, number[]>,
  comments: Record<number, string[]>,
): RoundPorts {
  return {
    supersededBriefs: (issue) => Promise.resolve(supersedes[issue] ?? []),
    comments: (issue) =>
      Promise.resolve(
        (comments[issue] ?? []).map((body) => ({
          body,
          url: `https://example.test/issues/${issue}#issuecomment-1`,
        })),
      ),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(unreadableVerdicts).mockImplementation((bodies) =>
    bodies.filter((body) => body.startsWith("UNREADABLE")),
  );
});

describe("unreadableAlong collects the unreadable verdicts of the briefs a brief supersedes", () => {
  const supersedes = { 10: [9], 9: [8] };
  const comments = {
    8: [UNREADABLE(8), "READABLE 8"],
    9: [UNREADABLE(9)],
    10: [UNREADABLE(10)],
  };

  it("returns the unreadable bodies of every earlier brief along the chain, not the brief's own", async () => {
    await expect(
      unreadableAlong(portsOver(supersedes, comments), 10),
    ).resolves.toEqual([UNREADABLE(8), UNREADABLE(9)]);
  });

  it("reads each earlier brief's comments and leaves the brief's own comments unread", async () => {
    await unreadableAlong(portsOver(supersedes, comments), 10);

    expect(unreadableVerdicts).toHaveBeenCalledWith([
      UNREADABLE(8),
      "READABLE 8",
    ]);
    expect(unreadableVerdicts).toHaveBeenCalledWith([UNREADABLE(9)]);
    expect(unreadableVerdicts).not.toHaveBeenCalledWith([UNREADABLE(10)]);
  });

  it("returns nothing for a brief that supersedes no other", async () => {
    await expect(unreadableAlong(portsOver({}, comments), 10)).resolves.toEqual(
      [],
    );
  });
});
