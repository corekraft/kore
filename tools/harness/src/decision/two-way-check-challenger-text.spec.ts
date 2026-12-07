import { beforeEach, describe, expect, it, vi } from "vitest";
import { challengerTextOf, type RouteInput } from "./two-way-check.js";
import { parseVerdict, type Verdict, type Writer } from "./markers.js";

vi.mock("./markers.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markers.js")>()),
  parseVerdict: vi.fn(),
}));

const ISSUE = 3651;
const AUTHOR = "decide-3651";
const DIGEST = "b".repeat(64);
const ESCALATION = "This choice costs 40 a month for every seat.";

const MARKED = "<!-- decision-verdict {} -->\nverdict text";
const PLAIN = "a comment with no verdict marker";

interface Parsed {
  readonly writer: Writer;
  readonly verdict: Verdict;
}

function parsed(fields: {
  readonly session?: string;
  readonly brief?: number;
  readonly counterArgument?: string;
}): Parsed {
  return {
    writer: {
      role: "challenger",
      session: fields.session ?? "challenge-3651",
      model: "claude-sonnet-5-5",
    },
    verdict: {
      brief: fields.brief ?? ISSUE,
      counterArgument: fields.counterArgument ?? ESCALATION,
      escalates: true,
      outsideProduct: false,
      digest: DIGEST,
      door: "one-way",
    },
  };
}

function input(overrides: Partial<RouteInput> = {}): RouteInput {
  return {
    brief: undefined,
    matched: undefined,
    reserved: [],
    verdicts: [],
    issue: ISSUE,
    author: AUTHOR,
    ...overrides,
  };
}

function givenVerdicts(reads: Record<string, Parsed | undefined>): string[] {
  const bodies = Object.keys(reads);
  vi.mocked(parseVerdict).mockImplementation((body) => {
    const read = reads[body];
    return read;
  });
  return bodies;
}

beforeEach(() => {
  vi.mocked(parseVerdict).mockReset();
  vi.mocked(parseVerdict).mockReturnValue(undefined);
});

describe("challengerTextOf", () => {
  it("gives the strongest counter-argument of a challenger's verdict on this brief", () => {
    const verdicts = givenVerdicts({ [MARKED]: parsed({}) });
    expect(challengerTextOf(input({ verdicts }))).toStrictEqual([ESCALATION]);
  });

  it("gives the counter-arguments of every counted verdict, escalating or not", () => {
    const verdicts = givenVerdicts({
      one: parsed({
        session: "challenge-a",
        counterArgument: "It costs 5 USD.",
      }),
      two: parsed({
        session: "challenge-b",
        counterArgument: "No cost, two-way.",
      }),
    });
    expect(challengerTextOf(input({ verdicts }))).toStrictEqual([
      "It costs 5 USD.",
      "No cost, two-way.",
    ]);
  });

  it("leaves out the verdict the brief's own author wrote", () => {
    const verdicts = givenVerdicts({
      [MARKED]: parsed({ session: AUTHOR }),
    });
    expect(challengerTextOf(input({ verdicts }))).toStrictEqual([]);
  });

  it("leaves out a verdict on another brief, when the brief is not carried from it", () => {
    const verdicts = givenVerdicts({
      [MARKED]: parsed({ brief: 9999 }),
    });
    expect(challengerTextOf(input({ verdicts }))).toStrictEqual([]);
  });

  it("gives the verdict of a carried brief when the verdict names the brief it came from", () => {
    const verdicts = givenVerdicts({
      [MARKED]: parsed({ brief: 3000 }),
    });
    expect(
      challengerTextOf(input({ verdicts, carriedFrom: 3000 })),
    ).toStrictEqual([ESCALATION]);
  });

  it("gives the body of an unreadable verdict, which counts as doubt, so the screen reads it", () => {
    const comments = [MARKED, PLAIN];
    expect(
      challengerTextOf(input({ comments, carriedUnreadable: [] })),
    ).toStrictEqual([MARKED]);
  });

  it("gives the body of an unreadable verdict carried from a superseded brief", () => {
    const carried = "<!-- decision-verdict {bad} -->\nold text";
    expect(
      challengerTextOf(input({ carriedUnreadable: [carried] })),
    ).toStrictEqual([carried]);
  });

  it("gives nothing when no verdict and no unreadable comment is given", () => {
    expect(challengerTextOf(input())).toStrictEqual([]);
  });
});
