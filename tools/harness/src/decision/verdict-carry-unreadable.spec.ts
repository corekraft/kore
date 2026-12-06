import { beforeEach, describe, expect, it, vi } from "vitest";
import { briefDigest, parseWriterMarker } from "./markers.js";
import { carriedRound, type CarryPorts } from "./verdict-carry.js";
import {
  currentVerdicts,
  hasOwnVerdict,
  latestRound,
  unreadableAlong,
} from "./verdict-rounds.js";

vi.mock("./markers.js", () => ({
  briefDigest: vi.fn(),
  parseWriterMarker: vi.fn(),
}));
vi.mock("./verdict-rounds.js", () => ({
  currentVerdicts: vi.fn(),
  hasOwnVerdict: vi.fn(),
  latestRound: vi.fn(),
  pastRoundCap: vi.fn(),
  unreadableAlong: vi.fn(),
}));

const UNREADABLE = '<!-- decision-verdict {"brief":9,"door":"maybe"} -->';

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
  vi.mocked(briefDigest).mockReturnValue("d".repeat(64));
  vi.mocked(parseWriterMarker).mockImplementation(
    (body) => ({ session: body.split(":")[0] }) as never,
  );
});

describe("carriedRound carries the unreadable verdicts of the briefs it supersedes", () => {
  it("carries them beside the latest readable round when the unreadable verdict flag is on", async () => {
    vi.mocked(latestRound).mockResolvedValue([given(9, "in", "first")]);
    vi.mocked(unreadableAlong).mockResolvedValue([UNREADABLE]);

    await expect(carriedRound(ports(), 10, true)).resolves.toEqual({
      from: 9,
      verdicts: ["first"],
      unreadable: [UNREADABLE],
    });
    expect(unreadableAlong).toHaveBeenCalledWith(expect.anything(), 10);
  });

  it("carries them over the brief's own readable verdict, which is the brief's current round", async () => {
    vi.mocked(hasOwnVerdict).mockResolvedValue(true);
    vi.mocked(unreadableAlong).mockResolvedValue([UNREADABLE]);
    vi.mocked(currentVerdicts).mockResolvedValue(["own"]);

    await expect(carriedRound(ports(), 10, true)).resolves.toEqual({
      from: 10,
      verdicts: ["own"],
      unreadable: [UNREADABLE],
    });
  });

  it("carries nothing over an own verdict when no earlier brief holds an unreadable one", async () => {
    vi.mocked(hasOwnVerdict).mockResolvedValue(true);
    vi.mocked(unreadableAlong).mockResolvedValue([]);

    await expect(carriedRound(ports(), 10, true)).resolves.toBeUndefined();
  });
});

describe("carriedRound with the unreadable verdict flag off", () => {
  it("reads no unreadable verdict and adds no unreadable field, as on main", async () => {
    vi.mocked(latestRound).mockResolvedValue([given(9, "in", "first")]);

    const carried = await carriedRound(ports(), 10);

    expect(carried).toEqual({ from: 9, verdicts: ["first"] });
    expect(carried).not.toHaveProperty("unreadable");
    expect(unreadableAlong).not.toHaveBeenCalled();
  });
});
