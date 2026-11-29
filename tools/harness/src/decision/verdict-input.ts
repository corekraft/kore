import type { DoorTests } from "./markers.js";

/**
 * The stdin of `decision post verdict` (ADR 0191, #2252): a challenger's verdict as sections under
 * the headings below. Pure: it reads text and returns the verdict's fields, or the reason it refuses.
 * The outside-product flag is a command flag, not a section, so it is not read here.
 */

export type VerdictDoor = "two-way" | "one-way";

export interface VerdictInput {
  readonly door: VerdictDoor;
  /** The four tests, each passing; present only for a two-way route. */
  readonly tests?: DoorTests;
  readonly counterArgument: string;
  readonly escalates: boolean;
}

/** The headings a verdict's stdin carries, as the challenger writes them. */
export const VERDICT_HEADINGS = {
  route: "Route",
  tests: "Two-way-door tests",
  counterArgument: "Strongest counter-argument",
  escalates: "Escalates",
} as const;

const HEADINGS: readonly string[] = Object.values(VERDICT_HEADINGS);
const CHECKBOX = /^\s*[-*] \[([ xX])\] /;
const NO_RESPONSE = "_No response_";

/** The lines under each known heading, in the body's order; a heading may appear more than once. */
function sectionsOf(text: string): Map<string, string[][]> {
  const sections = new Map<string, string[][]>();
  let current: string[] | undefined;
  for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
    const heading = /^### (.+?)\s*$/.exec(line)?.[1];
    if (heading !== undefined && HEADINGS.includes(heading)) {
      current = [];
      sections.set(heading, [...(sections.get(heading) ?? []), current]);
    } else {
      current?.push(line);
    }
  }
  return sections;
}

type Answer = { readonly text: string } | { readonly error: string };

/** The trimmed text under one heading, or the reason there is none. */
function answerOf(sections: Map<string, string[][]>, heading: string): Answer {
  const found = sections.get(heading) ?? [];
  if (found.length === 0) {
    return {
      error: `the "### ${heading}" section is missing; add it, as the verdict form has it`,
    };
  }
  if (found.length > 1) {
    return {
      error: `the "### ${heading}" section appears more than once; keep one and merge the others into it`,
    };
  }
  return { text: (found[0] ?? []).join("\n").trim() };
}

/** The four checkbox marks of the tests section, each true when ticked; a reason when not four. */
function testsOf(text: string): { marks: boolean[] } | { error: string } {
  const marks = text
    .split("\n")
    .map((line) => CHECKBOX.exec(line)?.[1])
    .filter((mark): mark is string => mark !== undefined)
    .map((mark) => mark.toLowerCase() === "x");
  if (marks.length !== 4) {
    return {
      error: `the tests section lists ${marks.length} tests, not the four two-way-door tests; keep the four checkboxes from the form`,
    };
  }
  return { marks };
}

/** The two-way route's tests: all four ticked, or a refusal that says the route is one-way. */
function passingTests(text: string): { tests: DoorTests } | { error: string } {
  const read = testsOf(text);
  if ("error" in read) {
    return read;
  }
  if (!read.marks.every(Boolean)) {
    return {
      error:
        "a two-way route needs all four tests ticked, and one is not; an unticked test makes the part a one-way door, so give route one-way instead",
    };
  }
  const [flagOrNoChange, revertable, noExternalEffect, destroysNothing] =
    read.marks;
  return {
    tests: {
      flagOrNoChange: flagOrNoChange === true,
      revertable: revertable === true,
      noExternalEffect: noExternalEffect === true,
      destroysNothing: destroysNothing === true,
    },
  };
}

/** The route's door and, for a two-way route, its tests; a refusal when the pair does not agree. */
function doorOf(
  sections: Map<string, string[][]>,
): { door: VerdictDoor; tests?: DoorTests } | { error: string } {
  const route = answerOf(sections, VERDICT_HEADINGS.route);
  if ("error" in route) {
    return route;
  }
  const name = route.text.toLowerCase();
  const hasTests = sections.has(VERDICT_HEADINGS.tests);
  if (name === "one-way") {
    if (hasTests) {
      return {
        error:
          'a one-way route carries no tests: remove the "### Two-way-door tests" section',
      };
    }
    return { door: "one-way" };
  }
  if (name !== "two-way") {
    return {
      error: `the route is "${route.text}", not two-way or one-way; write one of them`,
    };
  }
  const tests = answerOf(sections, VERDICT_HEADINGS.tests);
  if ("error" in tests) {
    return tests;
  }
  const passing = passingTests(tests.text);
  return "error" in passing
    ? passing
    : { door: "two-way", tests: passing.tests };
}

/** The counter-argument, or the reason it is missing. */
function counterOf(
  sections: Map<string, string[][]>,
): { counterArgument: string } | { error: string } {
  const answer = answerOf(sections, VERDICT_HEADINGS.counterArgument);
  if ("error" in answer) {
    return answer;
  }
  if (answer.text === "") {
    return {
      error:
        "the strongest counter-argument is empty; name the one argument against the recommendation that most deserves the owner's attention",
    };
  }
  if (answer.text === NO_RESPONSE) {
    return {
      error:
        "the strongest counter-argument reads _No response_; write the argument",
    };
  }
  return { counterArgument: answer.text };
}

/** Escalation as yes or no, or the reason it is neither. */
function escalatesOf(
  sections: Map<string, string[][]>,
): { escalates: boolean } | { error: string } {
  const answer = answerOf(sections, VERDICT_HEADINGS.escalates);
  if ("error" in answer) {
    return answer;
  }
  const word = answer.text.toLowerCase();
  if (word !== "yes" && word !== "no") {
    return {
      error: `Escalates is "${answer.text}", but it must be yes or no`,
    };
  }
  return { escalates: word === "yes" };
}

/**
 * The verdict a challenger wrote on stdin, checked section by section. Refused with the section it
 * names when a heading is missing or repeated, the route is neither door, a two-way route's tests are
 * not all ticked or not four, a one-way route carries tests, or the counter-argument or escalation
 * is not an answer.
 */
export function parseVerdictInput(
  text: string,
): { input: VerdictInput } | { error: string } {
  const sections = sectionsOf(text);
  const door = doorOf(sections);
  if ("error" in door) {
    return door;
  }
  const counter = counterOf(sections);
  if ("error" in counter) {
    return counter;
  }
  const escalates = escalatesOf(sections);
  if ("error" in escalates) {
    return escalates;
  }
  return {
    input: {
      door: door.door,
      ...(door.tests === undefined ? {} : { tests: door.tests }),
      counterArgument: counter.counterArgument,
      escalates: escalates.escalates,
    },
  };
}
