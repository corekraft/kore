import type { BriefDefault, BriefResult } from "./brief.js";
import {
  parseVerdict,
  type DoorTests,
  type Verdict,
  type Writer,
} from "./markers.js";

export type Route = "advisor" | "two-way" | "one-way";

export interface RouteInput {
  readonly brief: BriefResult | undefined;
  readonly matched: string | undefined;
  readonly reserved: readonly string[];
  readonly verdicts: readonly string[];
  readonly issue: number;
  readonly author: string;
  readonly charterOn?: boolean;
  readonly unreadableOn?: boolean;
  readonly zeroCostOn?: boolean;
  readonly comments?: readonly string[];
  readonly carriedUnreadable?: readonly string[];
  readonly carriedFrom?: number;
}

const VERDICT_MARKER = /^[\s>\uFEFF]*<!--\s*decision-verdict\b/m;

export function unreadableVerdicts(bodies: readonly string[]): string[] {
  return bodies.filter(
    (body) => VERDICT_MARKER.test(body) && parseVerdict(body) === undefined,
  );
}

export interface RouteDecision {
  readonly route: Route;
  readonly reasons: readonly string[];
}

const TWO_WAY_CATEGORIES: readonly string[] = ["product-scope", "architecture"];

const TESTS = [
  "flagOrNoChange",
  "revertable",
  "noExternalEffect",
  "destroysNothing",
] as const satisfies readonly (keyof DoorTests)[];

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

const DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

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

function testReasons(
  tests: DoorTests,
  checked: readonly (keyof DoorTests)[] = TESTS,
): string[] {
  return checked
    .filter((test) => !tests[test])
    .map((test) => `the two-way-door test ${test} is unticked`);
}

interface ReadVerdict {
  readonly writer: Writer;
  readonly verdict: Verdict;
}

function countedVerdicts(input: RouteInput): ReadVerdict[] {
  return input.verdicts.flatMap((body) => {
    const read = parseVerdict(body);
    if (
      read === undefined ||
      read.writer.session === input.author ||
      read.verdict.brief !== (input.carriedFrom ?? input.issue)
    ) {
      return [];
    }
    return [read];
  });
}

export function challengerTextOf(input: RouteInput): string[] {
  return [
    ...countedVerdicts(input).map((read) => read.verdict.counterArgument),
    ...unreadableVerdicts([
      ...(input.comments ?? []),
      ...(input.carriedUnreadable ?? []),
    ]),
  ];
}

export function countedModels(input: RouteInput): string[] {
  return [
    ...new Set(countedVerdicts(input).map((read) => read.writer.model)),
  ].sort();
}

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

const EXTERNAL_TESTS = ["noExternalEffect", "destroysNothing"] as const;

function charterRoute(input: RouteInput, tests: DoorTests): RouteDecision {
  const counted = countedVerdicts(input);
  const reasons = [
    ...(input.matched === undefined
      ? []
      : [`the matcher names the hard limit ${input.matched}`]),
    ...testReasons(tests, EXTERNAL_TESTS),
    ...(counted.some((read) => read.verdict.escalates)
      ? ["a challenger escalates"]
      : []),
    ...(counted.some((read) => read.verdict.door === "one-way")
      ? ["a challenger says one-way"]
      : []),
    ...(input.unreadableOn === true &&
    unreadableVerdicts([
      ...(input.comments ?? []),
      ...(input.carriedUnreadable ?? []),
    ]).length > 0
      ? [
          "a challenger's verdict comment on this brief or one it supersedes cannot be read, so it counts as doubt: remove that comment to clear it",
        ]
      : []),
  ];
  return reasons.length === 0
    ? { route: "advisor", reasons: ["the brief touches no hard limit"] }
    : { route: "one-way", reasons };
}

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
  if (input.charterOn === true) {
    return charterRoute(input, brief.tests);
  }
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
