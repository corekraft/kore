import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DecisionBrief } from "./brief.js";
import {
  plainScreenOf,
  screenedFor,
  screenHold,
  screenOn,
  type ScreenInput,
} from "./default-screen.js";
import { moneyScreenReason, screenedText } from "./money-screen.js";
import { challengerTextOf } from "./two-way-check.js";

vi.mock("./money-screen.js", () => ({
  moneyScreenReason: vi.fn(),
  screenedText: vi.fn(),
}));
vi.mock("./two-way-check.js", () => ({ challengerTextOf: vi.fn() }));

const ISSUE = 3754;
const AUTHOR = "decide-3754";
const BODY = "the brief body";
const SCREENED = "the question, the recommendation and the reversibility";
const COUNTER = "It costs $40 a month for every seat.";
const HOLD = "the money screen holds the brief's text";
const CURRENT = ["a verdict on the current digest"];
const CARRIED = ["a verdict carried over"];

const DECISION = {} as DecisionBrief;
const BRIEF = { brief: DECISION };

function input(overrides: Partial<ScreenInput> = {}): ScreenInput {
  return {
    issue: ISSUE,
    author: AUTHOR,
    body: BODY,
    matched: undefined,
    reserved: [],
    verdicts: [],
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(screenedText).mockReturnValue(SCREENED);
  vi.mocked(challengerTextOf).mockReturnValue([]);
  vi.mocked(moneyScreenReason).mockReturnValue(HOLD);
});

describe("screenOn is true when the default money screen or either advisor flag is on", () => {
  it("is on with decision-default-money-screen alone", () => {
    expect(screenOn(input({ moneyScreenOn: true }))).toBe(true);
  });

  it("is on with decision-no-default-advisor alone, and with decision-doubt-to-advisor alone", () => {
    expect(screenOn(input({ noDefaultAdvisorOn: true }))).toBe(true);
    expect(screenOn(input({ doubtOn: true }))).toBe(true);
  });

  it("is off with all three flags off", () => {
    expect(screenOn(input())).toBe(false);
  });
});

describe("screenedFor reads the brief's text alone while the screen is off", () => {
  it("gives the plain screened text, and reads no challenger text", () => {
    expect(screenedFor(input(), BRIEF, CURRENT)).toBe(SCREENED);
    expect(challengerTextOf).not.toHaveBeenCalled();
  });

  it("gives the plain screened text, read with every option", () => {
    plainScreenOf(BODY, DECISION);
    expect(screenedText).toHaveBeenCalledWith(BODY, DECISION, true);
  });
});

describe("screenedFor joins the counter-arguments into the screened text while the screen is on", () => {
  it("gives the screened text and the counter-argument as one line of single spaces", () => {
    vi.mocked(challengerTextOf).mockReturnValue([COUNTER]);
    expect(screenedFor(input({ moneyScreenOn: true }), BRIEF, CURRENT)).toBe(
      `${SCREENED} ${COUNTER}`,
    );
  });

  it("passes the current verdicts, the author and the verdict comments to the challenger text", () => {
    const verdicts = ["a verdict comment"];
    screenedFor(input({ moneyScreenOn: true, verdicts }), BRIEF, CURRENT);
    expect(challengerTextOf).toHaveBeenCalledWith(
      expect.objectContaining({
        verdicts: CURRENT,
        author: AUTHOR,
        comments: verdicts,
        carriedUnreadable: [],
        issue: ISSUE,
      }),
    );
  });

  it("passes the verdicts a brief carries over, and its carried round, in place of the current ones", () => {
    const carried = { from: 3700, verdicts: CARRIED, unreadable: ["bad"] };
    screenedFor(input({ moneyScreenOn: true, carried }), BRIEF, CURRENT);
    expect(challengerTextOf).toHaveBeenCalledWith(
      expect.objectContaining({
        verdicts: CARRIED,
        carriedFrom: 3700,
        carriedUnreadable: ["bad"],
      }),
    );
  });
});

describe("screenHold holds a text the money screen names, and only while the screen is on", () => {
  it("returns the money screen's reason for the joined text while the screen is on", () => {
    vi.mocked(challengerTextOf).mockReturnValue([COUNTER]);
    expect(screenHold(input({ doubtOn: true }), BRIEF, CURRENT)).toBe(HOLD);
    expect(moneyScreenReason).toHaveBeenCalledWith(
      `${SCREENED} ${COUNTER}`,
      false,
    );
  });

  it("passes the zero-cost release to the money screen only when the input turns it on", () => {
    screenHold(
      input({ moneyScreenOn: true, zeroCostOn: true }),
      BRIEF,
      CURRENT,
    );
    expect(moneyScreenReason).toHaveBeenLastCalledWith(SCREENED, true);
    screenHold(input({ moneyScreenOn: true }), BRIEF, CURRENT);
    expect(moneyScreenReason).toHaveBeenLastCalledWith(SCREENED, false);
  });

  it("returns nothing and reads no money screen while every flag is off", () => {
    expect(screenHold(input(), BRIEF, CURRENT)).toBeUndefined();
    expect(moneyScreenReason).not.toHaveBeenCalled();
  });
});
