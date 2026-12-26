import { beforeEach, describe, expect, it, vi } from "vitest";
import { matchedByParts } from "./matcher.js";
import { moneyScreenHolds } from "./money-screen.js";
import {
  advisorTakesNoDefault,
  ownerKeeps,
  releasedByMoneyOnly,
} from "./no-default-advisor.js";
import { RESERVED_CATEGORIES, reservedCategory } from "./reserved.js";

vi.mock("./matcher.js", () => ({ matchedByParts: vi.fn() }));
vi.mock("./money-screen.js", () => ({ moneyScreenHolds: vi.fn() }));
vi.mock("./reserved.js", async (importOriginal) => ({
  RESERVED_CATEGORIES: [
    ...(await importOriginal<typeof import("./reserved.js")>())
      .RESERVED_CATEGORIES,
  ],
  reservedCategory: vi.fn(),
}));

const SCREENED = "the screened text";
const brief = (text: string, category = "other-reserved") => ({
  category,
  parts: { question: "", other: [text] },
  screened: SCREENED,
  moneyOnly: true,
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(moneyScreenHolds).mockReturnValue(false);
});

describe("ownerKeeps with decision-keep-money-only on", () => {
  it("releases a brief that only its declared category or a reserved category keeps today, and reads no reserved category", () => {
    vi.mocked(reservedCategory).mockReturnValue("credentials");

    expect(ownerKeeps(brief("Which token does the job use?"))).toBe(false);
    expect(reservedCategory).not.toHaveBeenCalled();
  });

  it("keeps a brief that the charter matcher names, such as a hard limit or a secret path", () => {
    vi.mocked(matchedByParts).mockReturnValue("secret-path");

    expect(ownerKeeps(brief("Which store?"))).toBe(true);
    expect(matchedByParts).toHaveBeenCalledWith(
      { question: "", other: ["Which store?"] },
      true,
    );
  });

  it("keeps a brief that the external-and-spend pattern matches, although an earlier category matches it too", () => {
    expect(ownerKeeps(brief("Do we delete the old account?"))).toBe(true);
  });

  it("keeps a brief that the money screen holds", () => {
    vi.mocked(moneyScreenHolds).mockReturnValue(true);

    expect(ownerKeeps(brief("Which store?"))).toBe(true);
    expect(moneyScreenHolds).toHaveBeenCalledWith(SCREENED, false);
  });

  it("reads the money screen with the zero-cost release only when the brief turns it on", () => {
    vi.mocked(moneyScreenHolds).mockReturnValue(false);

    ownerKeeps({ ...brief("Which store?"), zeroCostOn: true });
    expect(moneyScreenHolds).toHaveBeenLastCalledWith(SCREENED, true);

    ownerKeeps(brief("Which store?"));
    expect(moneyScreenHolds).toHaveBeenLastCalledWith(SCREENED, false);
  });

  it.each([
    "Change decision/reserved to drop a word.",
    "Change reserved.ts.",
    "Change hard-limits.ts.",
    "Shorten the reserved list.",
    "Edit judge/charter-gather.ts.",
    "Move the charter gate.",
    "Add a charter path.",
    "Turn loop-merge-charter-guard off.",
    "Supersede ADR 0215.",
    "Does 0222 still apply?",
  ])("keeps a brief about the charter: %s", (text) => {
    expect(ownerKeeps(brief(text))).toBe(true);
  });

  it("keeps every brief when the external-and-spend entry is missing, because it fails closed", () => {
    const find = vi
      .spyOn(RESERVED_CATEGORIES, "find")
      .mockReturnValue(undefined);
    try {
      expect(ownerKeeps(brief("Which store?"))).toBe(true);
    } finally {
      find.mockRestore();
    }
  });
});

describe("the money-only rule on a no-default brief", () => {
  it("gives the advisor a brief that the rule releases", () => {
    expect(
      advisorTakesNoDefault({
        ...brief("Which token does the job use?"),
        on: true,
        noDefault: true,
      }),
    ).toBe(true);
  });
});

describe("releasedByMoneyOnly", () => {
  it("is true for a brief that today's rule keeps and the money-only rule releases", () => {
    expect(releasedByMoneyOnly(brief("Which token?"))).toBe(true);
  });

  it("is false for a brief that today's rule already releases", () => {
    expect(releasedByMoneyOnly(brief("Which store?", "architecture"))).toBe(
      false,
    );
  });

  it("is false for a brief that both rules keep", () => {
    vi.mocked(moneyScreenHolds).mockReturnValue(true);
    expect(releasedByMoneyOnly(brief("Which store?"))).toBe(false);
  });

  it("is false and reads no matcher when the flag is off", () => {
    expect(
      releasedByMoneyOnly({ ...brief("Which token?"), moneyOnly: false }),
    ).toBe(false);
    expect(matchedByParts).not.toHaveBeenCalled();
  });
});
