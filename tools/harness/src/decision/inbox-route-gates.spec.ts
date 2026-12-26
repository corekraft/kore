import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ONE_WAY_WAIT_LABEL,
  PAUSED_DECISION_LABEL,
  PAUSED_LABEL,
} from "./answer-labels.js";
import type { DecisionBrief } from "./brief.js";
import { gatesOf, heldByOwner } from "./inbox-route-gates.js";
import { matchedParts } from "./matched-text.js";
import { screenedText } from "./money-screen.js";

vi.mock("./matched-text.js", () => ({ matchedParts: vi.fn() }));
vi.mock("./money-screen.js", () => ({ screenedText: vi.fn() }));

const BODY = "the brief body";
const MATCHED = { question: "the question", other: ["and the options"] };
const SCREENED = "the question, the recommendation and the reversibility";

function brief(): { readonly brief: DecisionBrief } {
  return {
    brief: {
      question: "Which store holds the backups?",
      category: "product-scope",
      options: ["A", "B"],
      evidence: ["#2222"],
      recommendation: "A",
      tests: {
        flagOrNoChange: true,
        revertable: true,
        noExternalEffect: true,
        destroysNothing: true,
      },
      reversibility: "Behind an off flag.",
      unblocks: [3269],
      default: { kind: "none" },
    },
  };
}

function decision(labels: readonly string[] = []) {
  return { body: BODY, labels };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(matchedParts).mockReturnValue(MATCHED);
  vi.mocked(screenedText).mockReturnValue(SCREENED);
});

describe("heldByOwner", () => {
  it.each([ONE_WAY_WAIT_LABEL, PAUSED_DECISION_LABEL, PAUSED_LABEL])(
    "holds a decision labelled %s with the owner",
    (label) => {
      expect(heldByOwner(decision([label]))).toBe(true);
    },
  );

  it("does not hold a decision that carries no hold label", () => {
    expect(heldByOwner(decision(["shape:decision"]))).toBe(false);
  });
});

const NO_DEFAULT_ON = { "decision-no-default-advisor": true };
const DOUBT_ON = { "decision-doubt-to-advisor": true };
const BOTH_ON = { ...NO_DEFAULT_ON, ...DOUBT_ON };

describe("gatesOf", () => {
  it("gives no gate when both named flags are off, so the routes stay as before", () => {
    expect(gatesOf(decision(), brief(), {})).toEqual([]);
    expect(
      gatesOf(decision(), brief(), {
        "decision-no-default-advisor": false,
        "decision-doubt-to-advisor": false,
      }),
    ).toEqual([]);
    expect(screenedText).not.toHaveBeenCalled();
  });

  it("gives the no-default gate with its matched text and its screened text when only the no-default flag is on", () => {
    expect(gatesOf(decision(), brief(), NO_DEFAULT_ON)).toEqual([
      { on: true, parts: MATCHED, screened: SCREENED },
    ]);
  });

  it("gives the doubt gate with the same texts, after an undefined no-default gate, when the doubt flag is on", () => {
    expect(gatesOf(decision(), brief(), DOUBT_ON)).toEqual([
      undefined,
      { on: true, parts: MATCHED, screened: SCREENED },
    ]);
  });

  it("gives both gates when both flags are on", () => {
    expect(gatesOf(decision(), brief(), BOTH_ON)).toEqual([
      { on: true, parts: MATCHED, screened: SCREENED },
      { on: true, parts: MATCHED, screened: SCREENED },
    ]);
  });

  it.each([ONE_WAY_WAIT_LABEL, PAUSED_DECISION_LABEL, PAUSED_LABEL])(
    "gives a decision labelled %s gates that are off, so the money screen still reads it but no advisor takes it",
    (label) => {
      expect(gatesOf(decision([label]), brief(), BOTH_ON)).toEqual([
        { on: false, parts: MATCHED, screened: SCREENED },
        { on: false, parts: MATCHED, screened: SCREENED },
      ]);
    },
  );

  it("gives no gate to a decision the owner holds when both flags are off, so the routes stay as on main", () => {
    expect(gatesOf(decision([PAUSED_LABEL]), brief(), {})).toEqual([]);
    expect(screenedText).not.toHaveBeenCalled();
  });

  it("screens the decision body and its brief, reading every option after a subheading, when the no-default flag is on", () => {
    gatesOf(decision(), brief(), NO_DEFAULT_ON);
    expect(screenedText).toHaveBeenCalledWith(
      BODY,
      expect.objectContaining({ category: "product-scope" }),
      true,
    );
  });

  it("screens every option after a subheading when only the doubt flag is on, so the money screen reads the same options", () => {
    gatesOf(decision(), brief(), DOUBT_ON);
    expect(screenedText).toHaveBeenCalledWith(
      BODY,
      expect.objectContaining({ category: "product-scope" }),
      true,
    );
  });

  it("keeps the hard-limit text as on main, cut at a subheading, whichever advisor flag is on", () => {
    gatesOf(decision(), brief(), BOTH_ON);
    expect(matchedParts).toHaveBeenCalledWith(BODY, expect.anything(), true);
    expect(matchedParts).not.toHaveBeenCalledWith(
      BODY,
      expect.anything(),
      true,
      true,
    );
  });
});

describe("gatesOf with decision-keep-money-only", () => {
  it("marks each gate as money-only when the flag is on", () => {
    const gate = { on: true, parts: MATCHED, screened: SCREENED };
    expect(
      gatesOf(decision(), brief(), {
        ...BOTH_ON,
        "decision-keep-money-only": true,
      }),
    ).toEqual([
      { ...gate, moneyOnly: true },
      { ...gate, moneyOnly: true },
    ]);
  });

  it("gives no gate when it is the only flag on, so it moves no brief alone", () => {
    expect(
      gatesOf(decision(), brief(), { "decision-keep-money-only": true }),
    ).toEqual([]);
  });
});
