import { beforeEach, describe, expect, it, vi } from "vitest";
import { advisorTakesDoubt, DOUBT_ADVISOR_REASON } from "./doubt-to-advisor.js";
import { ownerKeeps } from "./no-default-advisor.js";

vi.mock("./no-default-advisor.js", () => ({
  ownerKeeps: vi.fn(),
}));

const TEXT = "Which store holds the backups?";
const SCREENED = "Which store? Use S3. Reversible by a flag.";

function routing(
  overrides: Partial<Parameters<typeof advisorTakesDoubt>[0]> = {},
) {
  return {
    on: true,
    charterOn: true,
    readable: true,
    category: "product-scope",
    parts: { question: "", other: [TEXT] },
    screened: SCREENED,
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("advisorTakesDoubt", () => {
  it("names the reason the advisor decides a doubted brief with a second challenger", () => {
    expect(DOUBT_ADVISOR_REASON).toBe(
      "the brief's door is in doubt, so the advisor decides it with a second challenger on a model other than the first's",
    );
  });

  it("is false and reads no keep rule when the flag is off, so the owner route stands", () => {
    expect(advisorTakesDoubt(routing({ on: false }))).toBe(false);
    expect(ownerKeeps).not.toHaveBeenCalled();
  });

  it("is false when the charter matcher is off, since only its one-way reasons are doubt", () => {
    expect(advisorTakesDoubt(routing({ charterOn: false }))).toBe(false);
    expect(ownerKeeps).not.toHaveBeenCalled();
  });

  it("is false for a brief that cannot be read, which stays one-way", () => {
    expect(advisorTakesDoubt(routing({ readable: false }))).toBe(false);
    expect(ownerKeeps).not.toHaveBeenCalled();
  });

  it("is false when the owner keeps the brief, so it never reaches the advisor", () => {
    vi.mocked(ownerKeeps).mockReturnValue(true);
    expect(advisorTakesDoubt(routing())).toBe(false);
  });

  it("applies the same keep rule as a no-default brief, to the brief's category, text and screened text", () => {
    vi.mocked(ownerKeeps).mockReturnValue(false);
    advisorTakesDoubt(routing({ category: "architecture" }));
    expect(ownerKeeps).toHaveBeenCalledWith({
      category: "architecture",
      parts: { question: "", other: [TEXT] },
      screened: SCREENED,
      zeroCostOn: false,
    });
  });

  it("hands the zero-cost release to the keep rule when the routing turns it on", () => {
    vi.mocked(ownerKeeps).mockReturnValue(false);
    advisorTakesDoubt(routing({ zeroCostOn: true }));
    expect(ownerKeeps).toHaveBeenCalledWith(
      expect.objectContaining({ zeroCostOn: true }),
    );
  });

  it("is false when the screened text is held, since the keep rule owns the money screen", () => {
    vi.mocked(ownerKeeps).mockReturnValue(true);
    expect(advisorTakesDoubt(routing({ category: "product-scope" }))).toBe(
      false,
    );
    expect(ownerKeeps).toHaveBeenCalledWith(
      expect.objectContaining({ screened: SCREENED }),
    );
  });

  it("hands the money-only rule to the keep rule when its flag is on", () => {
    advisorTakesDoubt(routing({ moneyOnly: true }));
    expect(ownerKeeps).toHaveBeenCalledWith({
      category: "product-scope",
      parts: { question: "", other: [TEXT] },
      screened: SCREENED,
      moneyOnly: true,
      zeroCostOn: false,
    });
  });

  it("is true for a doubted brief that the owner does not keep", () => {
    vi.mocked(ownerKeeps).mockReturnValue(false);
    expect(advisorTakesDoubt(routing())).toBe(true);
  });
});
