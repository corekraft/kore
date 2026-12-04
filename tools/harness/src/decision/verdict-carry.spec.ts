import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseWriterMarker } from "./markers.js";
import { carriedRound, type CarryPorts } from "./verdict-carry.js";
import { hasOwnVerdict, latestRound } from "./verdict-rounds.js";

vi.mock("./markers.js", () => ({ parseWriterMarker: vi.fn() }));
vi.mock("./verdict-rounds.js", () => ({
  hasOwnVerdict: vi.fn(),
  latestRound: vi.fn(),
}));

function ports(earlier: number[] = [9]): CarryPorts {
  return {
    comments: vi.fn(),
    supersededBy: vi.fn().mockResolvedValue(earlier),
    body: vi.fn((issue: number) => Promise.resolve(`author-of-${issue}:x`)),
  };
}

const given = (brief: number, session: string, name: string) =>
  ({ brief, session, body: name }) as never;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseWriterMarker).mockImplementation(
    (body) => ({ session: body.split(":")[0] }) as never,
  );
});

describe("carriedRound", () => {
  it("carries the latest round of an earlier brief, with the brief it was given on", async () => {
    vi.mocked(latestRound).mockResolvedValue([
      given(9, "in", "first"),
      given(9, "out", "second"),
    ]);

    await expect(carriedRound(ports(), 10)).resolves.toEqual({
      from: 9,
      verdicts: ["first", "second"],
    });
  });

  it("carries nothing over a brief's own verdict, even when an earlier brief got a later one", async () => {
    vi.mocked(hasOwnVerdict).mockResolvedValue(true);
    vi.mocked(latestRound).mockResolvedValue([given(9, "in", "late")]);

    await expect(carriedRound(ports(), 10)).resolves.toBeUndefined();
  });

  it("carries nothing when the chain holds no verdict", async () => {
    vi.mocked(latestRound).mockResolvedValue([]);

    await expect(carriedRound(ports(), 10)).resolves.toBeUndefined();
  });

  it("reads no issue for a brief that supersedes none", async () => {
    const reads = ports([]);

    await expect(carriedRound(reads, 10)).resolves.toBeUndefined();
    expect(latestRound).not.toHaveBeenCalled();
    expect(reads.body).not.toHaveBeenCalled();
  });

  it("drops a verdict given by the author of the brief it was given on", async () => {
    vi.mocked(latestRound).mockResolvedValue([
      given(9, "author-of-9", "own-author"),
      given(9, "out", "other"),
    ]);

    await expect(carriedRound(ports(), 10)).resolves.toEqual({
      from: 9,
      verdicts: ["other"],
    });
  });
});
