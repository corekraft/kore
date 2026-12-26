import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  advisorTakesNoDefault,
  NO_DEFAULT_ADVISOR_REASON,
} from "./no-default-advisor.js";
import { matchedByParts } from "./matcher.js";
import { moneyScreenHolds } from "./money-screen.js";
import { reservedCategory } from "./reserved.js";

vi.mock("./matcher.js", () => ({
  matchedByParts: vi.fn(),
}));
vi.mock("./money-screen.js", () => ({
  moneyScreenHolds: vi.fn(),
}));
vi.mock("./reserved.js", () => ({
  reservedCategory: vi.fn(),
}));

const TEXT = "Which store holds the backups?";
const SCREENED = "Which store? Use S3. Reversible by a flag.";
const PARTS = { question: "", other: [TEXT] };

function routing(
  overrides: Partial<Parameters<typeof advisorTakesNoDefault>[0]> = {},
) {
  return {
    on: true,
    category: "product-scope",
    noDefault: true,
    parts: PARTS,
    screened: SCREENED,
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(moneyScreenHolds).mockReturnValue(false);
});

describe("advisorTakesNoDefault", () => {
  it("names the reason the advisor decides a no-default brief", () => {
    expect(NO_DEFAULT_ADVISOR_REASON).toBe(
      "the brief names no default and touches no hard limit, secret path or owner-reserved category, so the advisor decides it",
    );
  });

  it("is false and reads no matcher when the flag is off, so the brief keeps its owner route", () => {
    expect(advisorTakesNoDefault(routing({ on: false }))).toBe(false);
    expect(matchedByParts).not.toHaveBeenCalled();
    expect(reservedCategory).not.toHaveBeenCalled();
  });

  it("is false for a brief that names a default, whatever the matchers say", () => {
    expect(advisorTakesNoDefault(routing({ noDefault: false }))).toBe(false);
    expect(matchedByParts).not.toHaveBeenCalled();
  });

  it("is true for a no-default brief that no matcher or declared category keeps with the owner", () => {
    expect(advisorTakesNoDefault(routing())).toBe(true);
  });

  it("is false when the charter matcher names a hard limit, so the owner still decides", () => {
    vi.mocked(matchedByParts).mockReturnValue("spend");
    expect(advisorTakesNoDefault(routing())).toBe(false);
    expect(matchedByParts).toHaveBeenCalledWith(PARTS, true);
  });

  it("is false when the charter matcher names a secret path", () => {
    vi.mocked(matchedByParts).mockReturnValue("secret-path");
    expect(advisorTakesNoDefault(routing())).toBe(false);
  });

  it("is false when the reserved matcher names an owner category such as destruction", () => {
    vi.mocked(reservedCategory).mockReturnValue("destruction");
    expect(advisorTakesNoDefault(routing())).toBe(false);
    expect(reservedCategory).toHaveBeenCalledWith(`\n${TEXT}`);
  });

  it("is true when the reserved matcher names only product scope or architecture (ADR 0215 gives them a default)", () => {
    vi.mocked(reservedCategory).mockReturnValue("architecture");
    expect(advisorTakesNoDefault(routing())).toBe(true);
    vi.mocked(reservedCategory).mockReturnValue("product-scope");
    expect(advisorTakesNoDefault(routing())).toBe(true);
  });

  it("is false when the brief declares the other-reserved category, whatever its text says", () => {
    expect(advisorTakesNoDefault(routing({ category: "other-reserved" }))).toBe(
      false,
    );
  });

  it("is false when the money screen holds the screened text, so the owner keeps money", () => {
    vi.mocked(moneyScreenHolds).mockReturnValue(true);
    expect(advisorTakesNoDefault(routing())).toBe(false);
    expect(moneyScreenHolds).toHaveBeenCalledWith(SCREENED, false);
  });

  it("reads the screened text, not the matcher text, through the money screen", () => {
    advisorTakesNoDefault(routing({ screened: "Pay 5." }));
    expect(moneyScreenHolds).toHaveBeenCalledWith("Pay 5.", false);
  });

  it("passes the zero-cost release to the money screen only when the routing turns it on", () => {
    advisorTakesNoDefault(routing({ zeroCostOn: true }));
    expect(moneyScreenHolds).toHaveBeenLastCalledWith(SCREENED, true);
  });

  it("reads the money screen only after the matchers keep nothing, so a kept brief is not screened again", () => {
    vi.mocked(matchedByParts).mockReturnValue("spend");
    expect(advisorTakesNoDefault(routing())).toBe(false);
    expect(moneyScreenHolds).not.toHaveBeenCalled();
  });

  it("is false when the screened text is held even though the reserved matcher names only product scope", () => {
    vi.mocked(reservedCategory).mockReturnValue("product-scope");
    vi.mocked(moneyScreenHolds).mockReturnValue(true);
    expect(advisorTakesNoDefault(routing())).toBe(false);
  });
});

describe("advisorTakesNoDefault with a question field that the charter matcher reads as hold all", () => {
  it("is false, with the question in the question field of the match", () => {
    const holdAll = "May we act while hold all stands";
    const parts = { question: holdAll, other: ["Option A"] };
    vi.mocked(matchedByParts).mockImplementation(({ question }) =>
      question === holdAll ? "charter" : undefined,
    );

    expect(advisorTakesNoDefault(routing({ parts }))).toBe(false);
    expect(matchedByParts).toHaveBeenCalledWith(parts, true);
  });
});
