import { beforeEach, describe, expect, it, vi } from "vitest";
import { chainOf, type ChainGraph } from "./slots-chain.js";
import {
  slotCandidates,
  type OpenPull,
  type SlotInputs,
} from "./slots-candidates.js";

// Factory mock: the chain walk is a unit of its own (slots-chain.spec.ts), so this spec stubs it and checks only the hand-off.
vi.mock("./slots-chain.js", () => ({ chainOf: vi.fn() }));

beforeEach(() => {
  vi.mocked(chainOf).mockReturnValue({ files: [], edges: [] });
});

const HEAD_A = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const HEAD_B = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const NONE = Number.MAX_SAFE_INTEGER;

const GRAPH: ChainGraph = {
  files: new Map([
    [10, ["src/ten.ts"]],
    [11, ["src/eleven.ts"]],
  ]),
  edges: [{ blocker: 10, blocked: 11 }],
};

/** The inputs of one candidate's flag, with nothing else: each spec changes what it needs. */
function inputs(overrides: Partial<SlotInputs> = {}): SlotInputs {
  return {
    flags: new Map([["ingress-agentgateway", [11]]]),
    pulls: [],
    rehearsals: [],
    graph: GRAPH,
    orderOf: () => undefined,
    ...overrides,
  };
}

describe("slotCandidates: the current head", () => {
  it("takes the head of the one open pull request that refs one of the flag's items", () => {
    const pulls: OpenPull[] = [{ number: 1, head: HEAD_A, issues: [11] }];
    expect(slotCandidates(inputs({ pulls }))).toEqual([
      expect.objectContaining({ flag: "ingress-agentgateway", head: HEAD_A }),
    ]);
  });

  it("has no head when two open pull requests ref the flag's items at different heads", () => {
    const pulls: OpenPull[] = [
      { number: 4, head: HEAD_A, issues: [11] },
      { number: 5, head: HEAD_B, issues: [11] },
    ];
    expect(slotCandidates(inputs({ pulls }))[0]?.head).toBeUndefined();
  });

  it("lists every open pull request that refs the flag's items, with its number and head, so a competing pair can be named", () => {
    const pulls: OpenPull[] = [
      { number: 4, head: HEAD_A, issues: [11] },
      { number: 5, head: HEAD_B, issues: [11] },
      { number: 6, head: HEAD_B, issues: [99] },
    ];
    expect(slotCandidates(inputs({ pulls }))[0]?.openPulls).toEqual([
      { number: 4, head: HEAD_A },
      { number: 5, head: HEAD_B },
    ]);
  });

  it("ignores an open pull request that refs none of the flag's items", () => {
    const pulls: OpenPull[] = [{ number: 2, head: HEAD_A, issues: [99] }];
    expect(slotCandidates(inputs({ pulls }))).toEqual([]);
  });
});

describe("slotCandidates: which flags are considered", () => {
  it("considers a flag with a rehearsal record but no open pull request, which then has no head", () => {
    const rehearsals = [
      { flag: "ingress-agentgateway", head: HEAD_A, passed: true },
    ];
    expect(slotCandidates(inputs({ rehearsals }))).toEqual([
      expect.objectContaining({
        flag: "ingress-agentgateway",
        head: undefined,
        openPulls: [],
      }),
    ]);
  });

  it("leaves out a flag with neither an open pull request nor a rehearsal record", () => {
    expect(slotCandidates(inputs())).toEqual([]);
  });

  it("matches a rehearsal to its flag by name only", () => {
    const rehearsals = [{ flag: "other-flag", head: HEAD_A, passed: true }];
    const pulls: OpenPull[] = [{ number: 1, head: HEAD_A, issues: [11] }];
    expect(
      slotCandidates(inputs({ pulls, rehearsals }))[0]?.rehearsals,
    ).toEqual([]);
  });
});

describe("slotCandidates: order, chain and objects", () => {
  it("takes the lowest lane position among the flag's items as its order", () => {
    const flags = new Map([["ingress-agentgateway", [10, 11]]]);
    const pulls: OpenPull[] = [{ number: 1, head: HEAD_A, issues: [10] }];
    const orderOf = (issue: number) => (issue === 10 ? 4 : 1);
    expect(slotCandidates(inputs({ flags, pulls, orderOf }))[0]?.order).toBe(1);
  });

  it("gives a flag with no lane position the last order", () => {
    const pulls: OpenPull[] = [{ number: 1, head: HEAD_A, issues: [11] }];
    expect(slotCandidates(inputs({ pulls }))[0]?.order).toBe(NONE);
  });

  it("hands the flag's items and the graph to chainOf, and copies its files and edges onto the candidate", () => {
    vi.mocked(chainOf).mockReturnValue({
      files: ["src/stub.ts"],
      edges: ["#7>#8"],
    });
    const pulls: OpenPull[] = [{ number: 1, head: HEAD_A, issues: [11] }];
    const candidate = slotCandidates(
      inputs({ flags: new Map([["ingress-agentgateway", [11, 12]]]), pulls }),
    )[0];
    expect(chainOf).toHaveBeenCalledWith([11, 12], GRAPH);
    expect(candidate?.files).toEqual(["src/stub.ts"]);
    expect(candidate?.edges).toEqual(["#7>#8"]);
  });

  it("records no rendered objects, since the rehearsal record holds none", () => {
    const pulls: OpenPull[] = [{ number: 1, head: HEAD_A, issues: [11] }];
    expect(slotCandidates(inputs({ pulls }))[0]?.objects).toBeUndefined();
  });
});
