import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  parseBrief,
  type DecisionBrief,
  type TriedReversibility,
} from "./brief.js";
import type { IssueRead } from "./ask-outside.js";
import { parseWriterMarker } from "./markers.js";
import { researchRefusal, triedQuoteOf } from "./ask-research.js";

// researchRefusal and triedQuoteOf are the units the research check runs: each reads one brief issue and
// decides from the writer marker and the brief parser. Every collaborator with behaviour is a mock (ADR 0098);
// the brief's constants stay real.

vi.mock("./brief.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./brief.js")>()),
  parseBrief: vi.fn(),
}));
vi.mock("./markers.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markers.js")>()),
  parseWriterMarker: vi.fn(),
}));

const BRIEF: IssueRead = { body: "BRIEF BODY", comments: [] };
const TRIED: TriedReversibility = {
  flag: "a flag behind the local overlay, off by default",
  split: "splitting the store into two halves",
  staged: "a staged rollout to one pane first",
  alternative: "keeping the old store beside the new one",
  firstStep: "write the migration behind the flag",
};
const RESEARCHER = {
  role: "researcher",
  session: "research-1",
  model: "claude-haiku-5-5",
};
const WRITER = {
  role: "writer",
  session: "writer-x",
  model: "claude-haiku-5-5",
};

const BASE: Omit<DecisionBrief, "tried"> = {
  question: "Which store holds the backups?",
  category: "product-scope",
  options: ["A", "B"],
  evidence: [],
  recommendation: "A",
  tests: {
    flagOrNoChange: true,
    revertable: true,
    noExternalEffect: true,
    destroysNothing: true,
  },
  reversibility: "none tried: the decision is one-way",
  unblocks: [],
  default: { kind: "none" },
};
const RESEARCHED: DecisionBrief = { ...BASE, tried: TRIED };
const UNRESEARCHED: DecisionBrief = BASE;

beforeEach(() => {
  vi.mocked(parseWriterMarker).mockReturnValue(RESEARCHER);
  vi.mocked(parseBrief).mockReturnValue({ brief: RESEARCHED });
});

describe("researchRefusal", () => {
  it("passes a brief that no writer marker names, since it is no brief", () => {
    vi.mocked(parseWriterMarker).mockReturnValue(undefined);

    expect(researchRefusal(BRIEF, 878)).toBeUndefined();
    expect(parseBrief).not.toHaveBeenCalled();
  });

  it("passes a researched brief whose reversibility section carries its five lines", () => {
    expect(researchRefusal(BRIEF, 878)).toBeUndefined();
    expect(parseBrief).toHaveBeenCalledWith("BRIEF BODY", {
      researchFirst: true,
    });
  });

  it("refuses a brief a non-researcher wrote, naming its role and the fix, with the send-back phrase", () => {
    vi.mocked(parseWriterMarker).mockReturnValue(WRITER);

    expect(researchRefusal(BRIEF, 878)).toBe(
      "Brief #878 is not asked about, so nothing is labelled or posted: send it back to the researcher: it was written by role writer, not researcher; a researcher spawned with `harness session spawn` must write it. Then rerun this ask.",
    );
  });

  it("refuses a researcher's brief whose reversibility section is missing lines, naming each missing field", () => {
    vi.mocked(parseBrief).mockReturnValue({
      missing: [
        {
          field: "reversibility",
          reason:
            'it is missing these lines: "flag", "split", "staged", "alternative", "first step"; write each of the five lines as "- <line>: what was tried and why it did not make the decision two-way" (flag, split, staged, alternative, first step)',
        },
      ],
    });

    expect(researchRefusal(BRIEF, 878)).toBe(
      'Brief #878 is not asked about, so nothing is labelled or posted: send it back to the researcher: What was tried to make it reversible: it is missing these lines: "flag", "split", "staged", "alternative", "first step"; write each of the five lines as "- <line>: what was tried and why it did not make the decision two-way" (flag, split, staged, alternative, first step). Then rerun this ask.',
    );
  });

  it("refuses a non-researcher brief and names both problems when its reversibility is also missing", () => {
    vi.mocked(parseWriterMarker).mockReturnValue(WRITER);
    vi.mocked(parseBrief).mockReturnValue({
      missing: [{ field: "reversibility", reason: "it has no lines" }],
    });

    const refusal = researchRefusal(BRIEF, 878);

    expect(refusal).toContain("it was written by role writer, not researcher");
    expect(refusal).toContain(
      "What was tried to make it reversible: it has no lines",
    );
  });
});

describe("triedQuoteOf", () => {
  it("returns the writer's session and the five tried lines of a researched brief", () => {
    expect(triedQuoteOf(BRIEF)).toEqual({
      session: "research-1",
      tried: TRIED,
    });
  });

  it("returns nothing for an issue no writer marker names, since it is no brief", () => {
    vi.mocked(parseWriterMarker).mockReturnValue(undefined);

    expect(triedQuoteOf(BRIEF)).toBeUndefined();
  });

  it("returns nothing when the brief parser finds no tried lines to quote", () => {
    vi.mocked(parseBrief).mockReturnValue({ brief: UNRESEARCHED });

    expect(triedQuoteOf(BRIEF)).toBeUndefined();
  });
});
