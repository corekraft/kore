import { beforeEach, describe, expect, it, vi } from "vitest";
import { briefDigest, parseWriterMarker } from "./markers.js";
import { carriedRound, type CarryPorts } from "./verdict-carry.js";
import { hasOwnVerdict, latestRound, pastRoundCap } from "./verdict-rounds.js";

vi.mock("./markers.js", () => ({
  briefDigest: vi.fn(),
  parseWriterMarker: vi.fn(),
}));
vi.mock("./verdict-rounds.js", () => ({
  hasOwnVerdict: vi.fn(),
  latestRound: vi.fn(),
  pastRoundCap: vi.fn(),
}));

function ports(earlier: number[] = [9]): CarryPorts {
  return {
    comments: vi.fn(),
    supersededBriefs: vi.fn().mockResolvedValue(earlier),
    body: vi.fn((issue: number) => Promise.resolve(`author-of-${issue}:x`)),
  };
}

const given = (brief: number, session: string, name: string) =>
  ({ brief, session, body: name }) as never;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(briefDigest).mockImplementation((body) => `digest of ${body}`);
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

  it("carries nothing for a brief under the cap that supersedes none", async () => {
    await expect(carriedRound(ports([]), 10)).resolves.toBeUndefined();
    expect(latestRound).not.toHaveBeenCalled();
  });

  it("carries the latest round over an edited brief's own verdicts once its rounds are spent", async () => {
    vi.mocked(hasOwnVerdict).mockResolvedValue(true);
    vi.mocked(pastRoundCap).mockResolvedValue(true);
    vi.mocked(latestRound).mockResolvedValue([given(10, "in", "last")]);
    const reads = ports([]);

    await expect(carriedRound(reads, 10)).resolves.toEqual({
      from: 10,
      verdicts: ["last"],
      spent: true,
    });
    expect(pastRoundCap).toHaveBeenCalledWith(
      reads,
      10,
      "digest of author-of-10:x",
    );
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
