import { beforeEach, describe, expect, it, vi } from "vitest";
import { DecisionError } from "./decision.js";
import { parseVerdict } from "./markers.js";
import {
  hasOwnVerdict,
  latestRound,
  pastRoundCap,
  refuseThirdRound,
  type RoundPorts,
} from "./verdict-rounds.js";

vi.mock("./markers.js", () => ({ parseVerdict: vi.fn() }));

const url = (name: string) => `https://example.com/${name}`;

function portsFor(
  comments: Record<number, string[]>,
  earlier: Record<number, number[]> = {},
): RoundPorts {
  return {
    comments: vi.fn((issue: number) =>
      Promise.resolve(
        (comments[issue] ?? []).map((body) => ({ body, url: url(body) })),
      ),
    ),
    supersededBriefs: vi.fn((issue: number) =>
      Promise.resolve(earlier[issue] ?? []),
    ),
  };
}

beforeEach(() => {
  vi.mocked(parseVerdict).mockImplementation((body) => {
    const [brief, digest, door, session] = body.split(":");
    return digest === undefined
      ? undefined
      : ({
          writer: { session },
          verdict: { brief: Number(brief), digest, door },
        } as unknown as ReturnType<typeof parseVerdict>);
  });
});

describe("refuseThirdRound", () => {
  it("allows the first and the second round", async () => {
    const ports = portsFor({ 10: ["10:a:one-way", "chat"] });

    await expect(refuseThirdRound(ports, 10, "a")).resolves.toBeUndefined();
    await expect(refuseThirdRound(ports, 10, "b")).resolves.toBeUndefined();
  });

  it("refuses a third round on an edited brief, naming the latest verdict that routes it", async () => {
    const ports = portsFor({ 10: ["10:a:two-way", "10:b:one-way"] });

    const error = await refuseThirdRound(ports, 10, "c").catch(
      (thrown: unknown) => thrown,
    );

    expect(error).toBeInstanceOf(DecisionError);
    expect((error as Error).message).toContain(url("10:b:one-way"));
    expect((error as Error).message).toContain("said one-way");
  });

  it("links the verdict that set the route in a mixed round", async () => {
    const ports = portsFor({
      10: ["10:a:two-way", "10:b:one-way", "10:b:two-way"],
    });

    await expect(refuseThirdRound(ports, 10, "c")).rejects.toThrow(
      `said one-way, at ${url("10:b:one-way")}`,
    );
  });

  it.each(["two-way", "one-way"])(
    "says the latest %s verdict stands and routes the brief, with no further command",
    async (door) => {
      const ports = portsFor({ 10: ["10:a:one-way:x", `10:b:${door}`] });

      await expect(refuseThirdRound(ports, 10, "c")).rejects.toThrow(
        `The latest round said ${door}, at ${url(`10:b:${door}`)}, and that verdict stands: do not argue the door type again. decision inbox, decision default and decision answer route this brief by that round, so run no further command.`,
      );
    },
  );

  it("counts rounds across the briefs this one supersedes", async () => {
    const ports = portsFor(
      { 8: ["8:a:one-way"], 9: ["9:b:two-way"] },
      { 10: [9], 9: [8] },
    );

    await expect(refuseThirdRound(ports, 10, "c")).rejects.toThrow(
      "said two-way",
    );
  });

  it("still lets the second challenger of a counted round give its verdict", async () => {
    const ports = portsFor({ 10: ["10:a:one-way", "10:b:one-way"] });

    await expect(refuseThirdRound(ports, 10, "b")).resolves.toBeUndefined();
  });

  it("counts no verdict that names another brief", async () => {
    const ports = portsFor({ 10: ["7:a:one-way", "7:b:one-way"] });

    await expect(refuseThirdRound(ports, 10, "c")).resolves.toBeUndefined();
  });

  it("ends on a supersession chain that loops or repeats", async () => {
    const ports = portsFor({}, { 10: [9, 9], 9: [10] });

    await expect(refuseThirdRound(ports, 10, "c")).resolves.toBeUndefined();
    expect(ports.comments).toHaveBeenCalledTimes(2);
  });
});

describe("pastRoundCap", () => {
  it("is true only for a text other than the latest round once two rounds are spent", async () => {
    const spent = portsFor({ 10: ["10:a:one-way", "10:b:two-way"] });
    const open = portsFor({ 10: ["10:a:one-way"] });

    await expect(pastRoundCap(spent, 10, "c")).resolves.toBe(true);
    await expect(pastRoundCap(spent, 10, "a")).resolves.toBe(true);
    await expect(pastRoundCap(spent, 10, "b")).resolves.toBe(false);
    await expect(pastRoundCap(open, 10, "c")).resolves.toBe(false);
  });
});

describe("latestRound", () => {
  it("gives every verdict of the last round along the chain, with its brief and writer", async () => {
    const ports = portsFor(
      { 8: ["8:a:one-way:x"], 9: ["9:b:two-way:y", "9:b:two-way:z"] },
      { 10: [9], 9: [8] },
    );

    await expect(latestRound(ports, 10)).resolves.toEqual([
      { brief: 9, session: "y", body: "9:b:two-way:y" },
      { brief: 9, session: "z", body: "9:b:two-way:z" },
    ]);
  });

  it("gives nothing when the chain holds no verdict", async () => {
    await expect(latestRound(portsFor({}), 10)).resolves.toEqual([]);
  });
});

describe("the latest round when one brief supersedes two", () => {
  const posted: Record<number, { body: string; url: string }[]> = {
    7: [{ body: "7:a:two-way:x", url: "https://x/7#issuecomment-100" }],
    8: [{ body: "8:b:one-way:y", url: "https://x/8#issuecomment-200" }],
  };

  it.each([[[7, 8]], [[8, 7]]])(
    "is the newest verdict's, whatever order %j was recorded in",
    async (earlier) => {
      const ports: RoundPorts = {
        comments: (issue) => Promise.resolve(posted[issue] ?? []),
        supersededBriefs: (issue) =>
          Promise.resolve(issue === 10 ? earlier : []),
      };

      await expect(latestRound(ports, 10)).resolves.toEqual([
        { brief: 8, session: "y", body: "8:b:one-way:y" },
      ]);
    },
  );
});

describe("hasOwnVerdict", () => {
  it("is true only for a verdict that names the brief itself", async () => {
    const ports = portsFor({ 10: ["10:a:one-way"], 11: ["10:a:one-way"] });

    await expect(hasOwnVerdict(ports, 10)).resolves.toBe(true);
    await expect(hasOwnVerdict(ports, 11)).resolves.toBe(false);
  });
});
