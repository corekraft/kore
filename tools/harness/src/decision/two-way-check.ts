import type { BriefDefault, BriefResult } from "./brief.js";
import {
  parseVerdict,
  type DoorTests,
  type Verdict,
  type Writer,
} from "./markers.js";

/**
 * The route a question takes (ADR 0191, refining ADR 0120): the advisor decides a question in no
 * reserved category at once; a two-way door gets a brief, a default and a date; everything else is
 * a one-way door that waits for the owner. The check is pure: it reads a parsed brief, the matcher's
 * result and the verdicts on record, and it never edits the matcher or the reserved list.
 */
export type Route = "advisor" | "two-way" | "one-way";

export interface RouteInput {
  /**
   * The parse of the brief, or undefined when the question declares no reserved category and so
   * is no brief. A brief that failed to parse is `{ missing }`, which routes one-way.
   */
  readonly brief: BriefResult | undefined;
  /** The matcher's result for the question and its action: a category name, or undefined when it matches nothing. */
  readonly matched: string | undefined;
  /** The reserved category names in force; product scope and architecture count only once this list names them. */
  readonly reserved: readonly string[];
  /** The raw bodies of the verdicts on record; each is read by parseVerdict, and an unreadable one counts as none. */
  readonly verdicts: readonly string[];
  /** The number of the brief's issue; a verdict on another brief counts as none. */
  readonly issue: number;
  /** The session that wrote the brief; a verdict from it counts as none. */
  readonly author: string;
}

export interface RouteDecision {
  readonly route: Route;
  /** Why the route was given: each reason a one-way route rests on, or the reason a two-way or advisor route holds. */
  readonly reasons: readonly string[];
}

/** The two categories a two-way door may be reserved as; every other reserved category is one-way. */
const TWO_WAY_CATEGORIES: readonly string[] = ["product-scope", "architecture"];

const TESTS = [
  "flagOrNoChange",
  "revertable",
  "noExternalEffect",
  "destroysNothing",
] as const satisfies readonly (keyof DoorTests)[];

/** The reasons a declared category, and a matcher name, reserve the question beyond the two-way categories. */
function categoryReasons(
  category: string,
  matched: string | undefined,
  reserved: readonly string[],
): string[] {
  const reasons: string[] = [];
  if (category === "other-reserved") {
    reasons.push("the declared category is another reserved one");
  } else if (TWO_WAY_CATEGORIES.includes(category)) {
    if (!reserved.includes(category)) {
      reasons.push(
        `the reserved list in force lacks ${category}, so it routes one-way`,
      );
    }
  }
  if (matched === undefined) {
    return reasons;
  }
  if (!TWO_WAY_CATEGORIES.includes(matched)) {
    reasons.push(
      `the matcher names ${matched}, which is reserved in anything but product scope or architecture`,
    );
  } else if (!reserved.includes(matched)) {
    reasons.push(
      `the reserved list in force lacks ${matched}, so it routes one-way`,
    );
  }
  return reasons;
}

/** A default date as the brief writes it, YYYY-MM-DD; anything else names no date. */
const DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The reasons the recommended default is missing: a none default, which a two-way door never takes,
 * or a dated default with no date it takes effect on. A two-way door needs both (ADR 0191).
 */
function defaultReasons(onSilence: BriefDefault): string[] {
  if (onSilence.kind === "none") {
    return [
      "the recommended default is none, so it routes one-way: a two-way door needs a default and its date",
    ];
  }
  return DATE_FORMAT.test(onSilence.date)
    ? []
    : [
        "the recommended default has no date, so it routes one-way: write the date it takes effect as YYYY-MM-DD",
      ];
}

/** The reasons the four two-way-door tests do not all pass: each unticked test named. */
function testReasons(tests: DoorTests): string[] {
  return TESTS.filter((test) => !tests[test]).map(
    (test) => `the two-way-door test ${test} is unticked`,
  );
}

interface ReadVerdict {
  readonly writer: Writer;
  readonly verdict: Verdict;
}

/** The verdicts that count: readable, for this brief, and not from the author's session. */
function countedVerdicts(input: RouteInput): ReadVerdict[] {
  return input.verdicts.flatMap((body) => {
    const read = parseVerdict(body);
    if (
      read === undefined ||
      read.writer.session === input.author ||
      read.verdict.brief !== input.issue
    ) {
      return [];
    }
    return [read];
  });
}

/**
 * The reasons the verdicts on record refuse a two-way door: an escalation or a one-way verdict, or
 * no two-way verdict from both an in-product and an outside-product challenger.
 */
function verdictReasons(input: RouteInput): string[] {
  const counted = countedVerdicts(input);
  const reasons: string[] = [];
  if (counted.some((read) => read.verdict.escalates)) {
    reasons.push("a challenger escalates");
  }
  if (counted.some((read) => read.verdict.door === "one-way")) {
    reasons.push("a challenger says one-way");
  }
  const twoWay = counted.filter((read) => read.verdict.door === "two-way");
  if (!twoWay.some((read) => !read.verdict.outsideProduct)) {
    reasons.push("no in-product challenger says two-way");
  }
  if (!twoWay.some((read) => read.verdict.outsideProduct)) {
    reasons.push("no outside-product challenger says two-way");
  }
  return reasons;
}

/**
 * The route a question takes. A question with no reserved category and no match is the advisor's.
 * A brief is two-way only when its declared category is product scope, architecture or an ADR
 * refinement, the matcher names nothing but product scope or architecture, the reserved list names
 * each of those it relies on, its default is a dated one (not none) with a date, all four tests are ticked, and two challengers, one in the product and
 * one outside it, both say two-way with no escalation and no one-way verdict. Any failed check is
 * one-way, with each failure as a reason.
 */
export function checkRoute(input: RouteInput): RouteDecision {
  if (input.brief === undefined) {
    return input.matched === undefined
      ? {
          route: "advisor",
          reasons: [
            "no reserved category is declared and the matcher matches nothing",
          ],
        }
      : {
          route: "one-way",
          reasons: [
            `the matcher names ${input.matched}, and the question declares no reserved category, so it cannot be a brief`,
          ],
        };
  }
  if ("missing" in input.brief) {
    return {
      route: "one-way",
      reasons: input.brief.missing.map(
        (missing) =>
          `the brief is unreadable: ${missing.field}, ${missing.reason}`,
      ),
    };
  }
  const { brief } = input.brief;
  const reasons = [
    ...categoryReasons(brief.category, input.matched, input.reserved),
    ...defaultReasons(brief.default),
    ...testReasons(brief.tests),
    ...verdictReasons(input),
  ];
  return reasons.length === 0
    ? {
        route: "two-way",
        reasons: [
          "all four tests pass, the matcher names no reserved category but product scope or architecture, and both challengers say two-way",
        ],
      }
    : { route: "one-way", reasons };
}

/**
 * The route a decision takes once the two-way check flag is read (#2254). With the flag on the check's
 * route stands. With it off a two-way door routes one-way, so path b stays closed, and the check's route
 * is returned only as `audited`; one-way and advisor routes are the same either way.
 */
export interface GatedRoute {
  /** The route the decision takes. */
  readonly route: Route;
  /** The check's own route, recorded either way so the audit can compare it with the challengers'. */
  readonly audited: Route;
  readonly reasons: readonly string[];
}

/** The reason a two-way door routes one-way while the flag is off. */
const TWO_WAY_OFF =
  "decision-two-way-check is off, so a two-way door routes one-way until it is activated";

/** The route the inbox and the default take: the check's own route, gated by the flag. */
export function decisionRoute(
  input: RouteInput,
  twoWayOn: boolean,
): GatedRoute {
  const computed = checkRoute(input);
  if (twoWayOn || computed.route !== "two-way") {
    return {
      route: computed.route,
      audited: computed.route,
      reasons: computed.reasons,
    };
  }
  return {
    route: "one-way",
    audited: "two-way",
    reasons: [...computed.reasons, TWO_WAY_OFF],
  };
}
