import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { NONE } from "./declaration.js";
import { requireReadIssues } from "./none-replay.js";
import { matchesNone } from "./none-replay-match.js";
import { readDiff, readPr } from "./pr-read.js";
import { hintsOf } from "./precheck-pattern.js";
import { assess } from "./verdict.js";

vi.mock("./diff.js", () => ({ parseDiff: vi.fn(() => []) }));
vi.mock("./manifest-source.js", () => ({
  withManifestSides: vi.fn(async () => []),
}));
vi.mock("./precheck-pattern.js", () => ({ hintsOf: vi.fn() }));
vi.mock("./pr-read.js", () => ({
  apiFor: vi.fn(() => vi.fn()),
  readDiff: vi.fn(),
  readPr: vi.fn(),
}));
vi.mock("./verdict.js", () => ({ assess: vi.fn() }));
vi.mock("./none-replay.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./none-replay.js")>()),
  requireReadIssues: vi.fn(),
}));

const context = { deps: { fs: {} } } as unknown as CommandContext;
const HINTS = { closedIssues: [] };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readPr).mockResolvedValue({ number: 7 } as never);
  vi.mocked(readDiff).mockResolvedValue({ local: false, text: "" } as never);
  vi.mocked(hintsOf).mockResolvedValue(HINTS);
});

describe("matchesNone: a pull request matches when the none rule assesses it so", () => {
  it("reports a match when the assessment matches", async () => {
    vi.mocked(assess).mockReturnValue({ patternMatches: true } as never);
    expect(await matchesNone(context, "/repo", "corekraft/kore", 7)).toBe(true);
  });

  it("reports no match when the assessment refuses", async () => {
    vi.mocked(assess).mockReturnValue({ patternMatches: false } as never);
    expect(await matchesNone(context, "/repo", "corekraft/kore", 7)).toBe(
      false,
    );
  });

  it("checks the issues the hints read, for the pull request it was given", async () => {
    vi.mocked(assess).mockReturnValue({ patternMatches: true } as never);
    await matchesNone(context, "/repo", "corekraft/kore", 7);
    expect(requireReadIssues).toHaveBeenCalledWith(7, HINTS);
  });

  it("gives the none pattern to the hints it reads for the pull request", async () => {
    vi.mocked(assess).mockReturnValue({ patternMatches: true } as never);
    await matchesNone(context, "/repo", "corekraft/kore", 7);
    expect(hintsOf).toHaveBeenCalledWith(
      NONE,
      expect.any(Function),
      "corekraft/kore",
      { number: 7 },
      [],
    );
  });

  it("assesses the pull request against the none pattern", async () => {
    vi.mocked(assess).mockReturnValue({ patternMatches: true } as never);
    await matchesNone(context, "/repo", "corekraft/kore", 7);
    expect(assess).toHaveBeenCalledWith(NONE, HINTS, []);
  });

  it("stops with the read failure, and reports no match, when an issue cannot be read", async () => {
    vi.mocked(requireReadIssues).mockImplementation(() => {
      throw new Error("closed issue could not be read");
    });
    await expect(
      matchesNone(context, "/repo", "corekraft/kore", 7),
    ).rejects.toThrow(/could not be read/);
    expect(assess).not.toHaveBeenCalled();
  });
});
