import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BriefResult, DecisionBrief } from "./brief.js";
import { checkRoute, type RouteInput } from "./two-way-check.js";
import {
  parseVerdict,
  type DoorTests,
  type Verdict,
  type Writer,
} from "./markers.js";
import { RESERVED_CATEGORIES } from "./reserved.js";
import { ADVISOR_FILES, SECRET_PATH_RULE } from "./matcher.js";

vi.mock("./markers.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markers.js")>()),
  parseVerdict: vi.fn(),
}));

/** A verdict body as parseVerdict reads it back: its writer and verdict, or undefined for an unreadable body. */
interface Parsed {
  readonly writer: Writer;
  readonly verdict: Verdict;
}

const ISSUE = 2253;
const AUTHOR = "decide-2253";
const DIGEST = "a".repeat(64);

const ALL_PASS: DoorTests = {
  flagOrNoChange: true,
  revertable: true,
  noExternalEffect: true,
  destroysNothing: true,
};

/** A brief that passes every check: a product-scope question with all four tests ticked. */
function brief(overrides: Partial<DecisionBrief> = {}): BriefResult {
  return {
    brief: {
      question: "Which store holds the backups?",
      category: "product-scope",
      options: ["A", "B"],
      evidence: ["#2222"],
      recommendation: "A",
      tests: ALL_PASS,
      reversibility: "Behind an off flag.",
      unblocks: [2264],
      default: { kind: "dated", option: "A", date: "2026-12-20" },
      ...overrides,
    },
  };
}

/** A challenger's verdict as parseVerdict returns it: two-way with every test passing unless one-way is asked. */
function verdict(fields: {
  readonly door?: "two-way" | "one-way";
  readonly outsideProduct: boolean;
  readonly escalates?: boolean;
  readonly session?: string;
  readonly brief?: number;
}): Parsed {
  const common = {
    brief: fields.brief ?? ISSUE,
    counterArgument: "The flag still ships the dead path.",
    escalates: fields.escalates ?? false,
    outsideProduct: fields.outsideProduct,
    digest: DIGEST,
  };
  const body: Verdict =
    fields.door === "one-way"
      ? { ...common, door: "one-way" }
      : { ...common, door: "two-way", tests: ALL_PASS };
  return {
    writer: {
      role: "challenger",
      session: fields.session ?? "challenge-2253",
      model: "claude-sonnet-5-5",
    },
    verdict: body,
  };
}

const IN_PRODUCT_TWO_WAY = verdict({ outsideProduct: false });
const OUTSIDE_PRODUCT_TWO_WAY = verdict({ outsideProduct: true });

interface CheckOptions {
  readonly brief?: BriefResult | undefined;
  readonly matched?: string;
  readonly reserved?: readonly string[];
  readonly record?: readonly (Parsed | undefined)[];
  readonly author?: string;
}

/**
 * Runs the check over the given options. Each verdict on record is a body that parseVerdict reads
 * back as its parsed value, or as nothing; the default record is a passing two-way pair.
 */
function check(options: CheckOptions = {}) {
  const record = options.record ?? [
    IN_PRODUCT_TWO_WAY,
    OUTSIDE_PRODUCT_TWO_WAY,
  ];
  const bodies = record.map((_, index) => `verdict body ${index}`);
  vi.mocked(parseVerdict).mockImplementation((body) => {
    const index = bodies.indexOf(body);
    return index === -1 ? undefined : record[index];
  });
  const input: RouteInput = {
    brief: "brief" in options ? options.brief : brief(),
    matched: options.matched,
    reserved: options.reserved ?? ["product-scope", "architecture"],
    verdicts: bodies,
    issue: ISSUE,
    author: options.author ?? AUTHOR,
  };
  return checkRoute(input);
}

beforeEach(() => {
  vi.mocked(parseVerdict).mockReset();
});

describe("a question that declares no reserved category", () => {
  it("routes to the advisor when the matcher matches nothing", () => {
    const decision = check({ brief: undefined });

    expect(decision.route).toBe("advisor");
    expect(decision.reasons.length).toBeGreaterThan(0);
  });

  it("routes one-way, never to the advisor, when the matcher names a reserved category", () => {
    expect(check({ brief: undefined, matched: "destruction" }).route).toBe(
      "one-way",
    );
  });

  it("routes one-way when the matcher names the advisor's own files", () => {
    expect(check({ brief: undefined, matched: ADVISOR_FILES }).route).toBe(
      "one-way",
    );
  });
});

/** The two categories a two-way door may be reserved as (ADR 0191); a matcher naming either one does not make a question one-way by that alone. */
const TWO_WAY_CATEGORIES: readonly string[] = ["product-scope", "architecture"];

describe("a brief the matcher reserves", () => {
  it.each(
    RESERVED_CATEGORIES.map((entry) => entry.category)
      .filter((category) => !TWO_WAY_CATEGORIES.includes(category))
      .concat(ADVISOR_FILES, SECRET_PATH_RULE),
  )(
    "routes one-way when the matcher names %s, which is reserved in anything but product scope or architecture",
    (matched) => {
      expect(check({ matched }).route).toBe("one-way");
    },
  );

  it.each([
    "flagOrNoChange",
    "revertable",
    "noExternalEffect",
    "destroysNothing",
  ] as const)(
    "routes one-way when the test %s is unticked, however the challengers vote",
    (test) => {
      const decision = check({
        brief: brief({ tests: { ...ALL_PASS, [test]: false } }),
      });

      expect(decision.route).toBe("one-way");
      expect(decision.reasons.join(" ")).toContain(test);
    },
  );

  it("routes one-way when the brief is unreadable, its missing fields named", () => {
    const decision = check({
      brief: {
        missing: [{ field: "tests", reason: "it lists 2 tests" }],
      },
    });

    expect(decision.route).toBe("one-way");
    expect(decision.reasons.join(" ")).toContain("it lists 2 tests");
  });
});

describe("a brief that a reserved category declares", () => {
  it("routes one-way when the declared category is another reserved one, even with every other check passing", () => {
    const decision = check({
      brief: brief({ category: "other-reserved" }),
    });

    expect(decision.route).toBe("one-way");
  });

  it("routes two-way for product scope when the matcher is silent, the reserved list names product scope, and both challengers pass", () => {
    expect(check({ reserved: ["product-scope", "architecture"] }).route).toBe(
      "two-way",
    );
  });

  it("routes two-way for architecture when the matcher is silent, the reserved list names architecture, and both challengers pass", () => {
    expect(
      check({
        brief: brief({ category: "architecture" }),
        reserved: ["product-scope", "architecture"],
      }).route,
    ).toBe("two-way");
  });

  it("routes two-way for an ADR refinement the matcher is silent on, without the reserved list naming any product-scope category", () => {
    expect(
      check({
        brief: brief({ category: "adr-refinement" }),
        reserved: [],
      }).route,
    ).toBe("two-way");
  });

  it("routes two-way for an ADR refinement when the matcher names product scope and the reserved list names it", () => {
    expect(
      check({
        brief: brief({ category: "adr-refinement" }),
        matched: "product-scope",
        reserved: ["product-scope", "architecture"],
      }).route,
    ).toBe("two-way");
  });

  it("routes one-way for an ADR refinement the matcher reads as a supersession", () => {
    expect(
      check({
        brief: brief({ category: "adr-refinement" }),
        matched: "adr-reversal",
        reserved: [],
      }).route,
    ).toBe("one-way");
  });
});

describe("product scope and architecture against the reserved list in force", () => {
  it("routes one-way for product scope while the reserved list lacks product scope", () => {
    const decision = check({ reserved: ["destruction", "architecture"] });

    expect(decision.route).toBe("one-way");
    expect(decision.reasons.join(" ")).toContain("product-scope");
  });

  it("routes one-way for architecture while the reserved list lacks architecture", () => {
    expect(
      check({
        brief: brief({ category: "architecture" }),
        reserved: ["product-scope", "destruction"],
      }).route,
    ).toBe("one-way");
  });

  it("routes one-way when the matcher names product scope but the reserved list lacks it", () => {
    expect(
      check({
        brief: brief({ category: "adr-refinement" }),
        matched: "product-scope",
        reserved: [],
      }).route,
    ).toBe("one-way");
  });
});

describe("the challenger verdicts on record", () => {
  it("routes one-way when a verdict on record escalates", () => {
    const decision = check({
      record: [
        IN_PRODUCT_TWO_WAY,
        {
          ...OUTSIDE_PRODUCT_TWO_WAY,
          verdict: { ...OUTSIDE_PRODUCT_TWO_WAY.verdict, escalates: true },
        },
      ],
    });

    expect(decision.route).toBe("one-way");
  });

  it("routes one-way when a challenger says one-way, even beside two-way verdicts", () => {
    const decision = check({
      record: [
        IN_PRODUCT_TWO_WAY,
        OUTSIDE_PRODUCT_TWO_WAY,
        verdict({
          door: "one-way",
          outsideProduct: false,
          session: "challenge-b",
        }),
      ],
    });

    expect(decision.route).toBe("one-way");
  });

  it("routes one-way when no outside-product verdict is on record", () => {
    expect(check({ record: [IN_PRODUCT_TWO_WAY] }).route).toBe("one-way");
  });

  it("routes one-way when no in-product verdict is on record", () => {
    expect(check({ record: [OUTSIDE_PRODUCT_TWO_WAY] }).route).toBe("one-way");
  });

  it("routes one-way when no verdict is on record", () => {
    expect(check({ record: [] }).route).toBe("one-way");
  });

  it("routes one-way when the only verdicts are from the author's session", () => {
    const record = [
      verdict({ outsideProduct: false, session: AUTHOR }),
      verdict({ outsideProduct: true, session: AUTHOR }),
    ];

    expect(check({ record }).route).toBe("one-way");
  });

  it("counts an escalating verdict from the author's session as none, so a passing challenger still routes two-way", () => {
    const record = [
      verdict({ outsideProduct: false, escalates: true, session: AUTHOR }),
      IN_PRODUCT_TWO_WAY,
      OUTSIDE_PRODUCT_TWO_WAY,
    ];

    expect(check({ record }).route).toBe("two-way");
  });

  it("counts a verdict without a sender line as none", () => {
    expect(check({ record: [undefined, OUTSIDE_PRODUCT_TWO_WAY] }).route).toBe(
      "one-way",
    );
  });

  it("counts a verdict on another brief as none", () => {
    const record = [
      verdict({ outsideProduct: false, brief: ISSUE + 1 }),
      OUTSIDE_PRODUCT_TWO_WAY,
    ];

    expect(check({ record }).route).toBe("one-way");
  });
});
