import { optionLetterOf } from "./option-name.js";
import type { DoorTests } from "./markers.js";

/**
 * The typed brief of an owner decision (ADR 0191), read from the body of an issue filed from the
 * decision brief form. Pure: it reads text and returns a brief or the fields still missing. The
 * two-way check (#2253), the inbox (#2262) and the default (#2264) will read briefs only through
 * this function.
 */

/** Each brief field, keyed as the brief names it, with the form's heading that carries it. */
export const BRIEF_FIELDS = [
  { key: "question", heading: "Question" },
  { key: "category", heading: "Declared category" },
  { key: "options", heading: "Options" },
  { key: "evidence", heading: "Evidence links" },
  { key: "recommendation", heading: "Recommendation" },
  { key: "tests", heading: "Two-way-door tests" },
  { key: "reversibility", heading: "What was tried to make it reversible" },
  { key: "unblocks", heading: "Unblocks" },
  { key: "default", heading: "Recommended default and its date, or none" },
] as const;

export type BriefFieldKey = (typeof BRIEF_FIELDS)[number]["key"];

/** The four declared categories the form offers (ADR 0191). */
export type BriefCategory =
  "product-scope" | "architecture" | "adr-refinement" | "other-reserved";

/** The default taken on silence: none for a one-way door, else the option and the date it takes effect. */
export type BriefDefault =
  | { readonly kind: "none" }
  | { readonly kind: "dated"; readonly option: string; readonly date: string };

export interface DecisionBrief {
  readonly question: string;
  readonly category: BriefCategory;
  readonly options: readonly string[];
  readonly evidence: readonly string[];
  readonly recommendation: string;
  /** The four two-way-door tests; an unticked test is false, never missing. */
  readonly tests: DoorTests;
  /** What was tried to make the decision reversible, or none tried with why. */
  readonly reversibility: string;
  /** The five lines of the reversibility section, present only when decision-research-first is on. */
  readonly tried?: TriedReversibility;
  /** The issue numbers the decision unblocks; empty for "none". */
  readonly unblocks: readonly number[];
  readonly default: BriefDefault;
}

/**
 * The five things tried to make a decision reversible, one line each, read with decision-research-first
 * on. Each line says what was tried and why it did not make the decision two-way.
 */
export interface TriedReversibility {
  readonly flag: string;
  readonly split: string;
  readonly staged: string;
  readonly alternative: string;
  readonly firstStep: string;
}

export interface BriefOptions {
  /** Whether decision-research-first is on: the reversibility section must then carry the five lines. */
  readonly researchFirst?: boolean;
}

export interface MissingField {
  readonly field: BriefFieldKey;
  /** What is wrong with the field and how to fix it, in one sentence. */
  readonly reason: string;
}

export type BriefResult =
  | { readonly brief: DecisionBrief }
  | { readonly missing: readonly MissingField[] };

/** A field's answer, or the reason it is not one. */
type Outcome<T> = { readonly value: T } | { readonly reason: string };

const NO_RESPONSE = "_No response_";

const CATEGORIES: readonly (readonly [
  prefix: string,
  category: BriefCategory,
])[] = [
  ["Product scope", "product-scope"],
  ["Architecture", "architecture"],
  ["ADR refinement", "adr-refinement"],
  ["Another reserved category", "other-reserved"],
];

const DATE = /(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/g;
const ISSUE_NUMBER = /(?:^|[^\w])#([1-9]\d*)\b/g;
const BULLET = /^\s*(?:[-*]|\d+[.)])\s+/;
const CHECKBOX = /^\s*[-*] \[([ xX])\] /;
const NONE = /^none\.?$/i;
const SEPARATORS = /^[\s,;:()\-–—]+|[\s,;:()\-–—]+$/g;

/** The five labels the reversibility section's lines start with, in the form's order. */
const TRIED_LABELS = ["flag", "split", "staged", "alternative", "first step"];

/** A bulleted or numbered line that starts with one of the five labels and then has text. */
const TRIED_LINE =
  /^\s*(?:[-*]|\d+[.)])\s+(flag|split|staged|alternative|first\s+step)\s*:\s*(.*\S)\s*$/i;

/**
 * The lines under each brief heading, in the body's order. A line that is not one of those
 * headings, such as a `###` the owner wrote in an answer, stays in the text above it.
 */
function sectionsOf(body: string): Map<string, string[][]> {
  const headings = new Set<string>(BRIEF_FIELDS.map((field) => field.heading));
  const sections = new Map<string, string[][]>();
  let current: string[] | undefined;
  for (const line of body.replace(/\r\n/g, "\n").split("\n")) {
    const heading = /^### (.+?)\s*$/.exec(line)?.[1];
    if (heading !== undefined && headings.has(heading)) {
      current = [];
      sections.set(heading, [...(sections.get(heading) ?? []), current]);
    } else {
      current?.push(line);
    }
  }
  return sections;
}

/** The trimmed text under one heading, or the reason it is not an answer. */
function textOf(
  sections: Map<string, string[][]>,
  heading: string,
): Outcome<string> {
  const found = sections.get(heading) ?? [];
  if (found.length === 0) {
    return {
      reason: `its heading "${heading}" is absent from the body; add the "### ${heading}" section from the decision brief form`,
    };
  }
  if (found.length > 1) {
    return {
      reason: `its heading "${heading}" appears more than once; keep one "### ${heading}" section and merge the others into it`,
    };
  }
  const text = (found[0] ?? []).join("\n").trim();
  if (text === "") {
    return { reason: "it is empty; write an answer" };
  }
  if (text === NO_RESPONSE) {
    return { reason: "it reads _No response_; write an answer" };
  }
  return { value: text };
}

/** The lines of a list answer without their bullets, blank lines dropped; a reason when none remain. */
function listOf(text: string, what: string): Outcome<string[]> {
  const lines = text
    .split("\n")
    .map((line) => line.replace(BULLET, "").trim())
    .filter((line) => line !== "");
  return lines.length === 0
    ? { reason: `it lists no ${what}; put each one on its own line` }
    : { value: lines };
}

/**
 * The options of an Options section (#2846): the lines that open with their letter, so a sentence written after
 * the options is no option. A list with no lettered line reads each line as an option, as it always has.
 */
function optionsOf(text: string): Outcome<string[]> {
  const listed = listOf(text, "option");
  if ("reason" in listed) {
    return listed;
  }
  const lettered = listed.value.filter((line) => optionLetterOf(line));
  return { value: lettered.length > 0 ? lettered : listed.value };
}

function categoryOf(text: string): Outcome<BriefCategory> {
  const match = CATEGORIES.find(([prefix]) => text.startsWith(prefix));
  return match === undefined
    ? {
        reason:
          "it is not one of the four declared categories; choose one the form offers",
      }
    : { value: match[1] };
}

function testsOf(text: string): Outcome<DoorTests> {
  const marks = text
    .split("\n")
    .map((line) => CHECKBOX.exec(line)?.[1])
    .filter((mark): mark is string => mark !== undefined);
  if (marks.length !== 4) {
    return {
      reason: `it lists ${marks.length} tests, not the four two-way-door tests; keep the four checkboxes from the form`,
    };
  }
  const [flagOrNoChange, revertable, noExternalEffect, destroysNothing] =
    marks.map((mark) => mark.toLowerCase() === "x");
  return {
    value: {
      flagOrNoChange: flagOrNoChange === true,
      revertable: revertable === true,
      noExternalEffect: noExternalEffect === true,
      destroysNothing: destroysNothing === true,
    },
  };
}

/**
 * The five lines of a reversibility section, each read from its label. A label with no text after it
 * counts as missing, and the reason names every missing line.
 */
function triedOf(text: string): Outcome<TriedReversibility> {
  const values = new Map<string, string>();
  for (const line of text.split("\n")) {
    const match = TRIED_LINE.exec(line);
    const label = match?.[1]?.toLowerCase().replace(/\s+/g, " ");
    const value = match?.[2];
    if (label !== undefined && value !== undefined && !values.has(label)) {
      values.set(label, value);
    }
  }
  const missing = TRIED_LABELS.filter((label) => !values.has(label));
  if (missing.length > 0) {
    return {
      reason: `it is missing these lines: ${missing.map((label) => `"${label}"`).join(", ")}; write each of the five lines as "- <line>: what was tried and why it did not make the decision two-way" (flag, split, staged, alternative, first step)`,
    };
  }
  const [flag = "", split = "", staged = "", alternative = "", firstStep = ""] =
    TRIED_LABELS.map((label) => values.get(label) ?? "");
  return { value: { flag, split, staged, alternative, firstStep } };
}

function unblocksOf(text: string): Outcome<number[]> {
  if (NONE.test(text)) {
    return { value: [] };
  }
  const numbers = [...text.matchAll(ISSUE_NUMBER)].map((match) =>
    Number(match[1]),
  );
  const unique = [...new Set(numbers)];
  return unique.length === 0
    ? {
        reason:
          "it names no issue number; write the issues it unblocks as #101 and #102, or none",
      }
    : { value: unique };
}

/** Whether a YYYY-MM-DD names a real calendar day, so 2026-02-30 does not. */
function isRealDay(date: string): boolean {
  const [year, month, day] = date.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    return false;
  }
  const at = new Date(Date.UTC(year, month - 1, day));
  return (
    at.getUTCFullYear() === year &&
    at.getUTCMonth() === month - 1 &&
    at.getUTCDate() === day
  );
}

function defaultOf(text: string): Outcome<BriefDefault> {
  if (NONE.test(text)) {
    return { value: { kind: "none" } };
  }
  const dates = [...text.matchAll(DATE)].map((match) => match[0]);
  const [date] = dates;
  if (date === undefined) {
    return {
      reason:
        "it has no date; write the default taken on silence and its date as YYYY-MM-DD, or none",
    };
  }
  if (dates.length > 1) {
    return {
      reason:
        "it names more than one date; keep the one date the default takes effect",
    };
  }
  if (!isRealDay(date)) {
    return {
      reason: `${date} is not a real date; write the date as YYYY-MM-DD`,
    };
  }
  const option = text.replace(date, "").replace(SEPARATORS, "");
  return option === ""
    ? {
        reason:
          "it names no default, only a date; write the default taken on silence, then its date",
      }
    : { value: { kind: "dated", option, date } };
}

/**
 * The typed brief an issue body carries, or the fields still missing from it. Every missing field
 * is reported, not only the first, so the author fixes the whole form in one pass. With
 * `researchFirst`, the reversibility section must also carry its five lines (as `tried`).
 */
export function parseBrief(
  body: string,
  settings: BriefOptions = {},
): BriefResult {
  const researchFirst = settings.researchFirst === true;
  const sections = sectionsOf(body);
  const missing: MissingField[] = [];
  const take = <T>(key: BriefFieldKey, outcome: Outcome<T>): T | undefined => {
    if ("reason" in outcome) {
      missing.push({ field: key, reason: outcome.reason });
      return undefined;
    }
    return outcome.value;
  };
  const heading = (key: BriefFieldKey): string =>
    BRIEF_FIELDS.find((field) => field.key === key)?.heading ?? key;
  const text = (key: BriefFieldKey) => textOf(sections, heading(key));

  const question = take("question", text("question"));
  const category = take("category", mapOutcome(text("category"), categoryOf));
  const options = take("options", mapOutcome(text("options"), optionsOf));
  const evidence = take(
    "evidence",
    mapOutcome(text("evidence"), (value) => listOf(value, "evidence link")),
  );
  const recommendation = take("recommendation", text("recommendation"));
  const tests = take("tests", mapOutcome(text("tests"), testsOf));
  const reversibility = take("reversibility", text("reversibility"));
  const tried =
    researchFirst && reversibility !== undefined
      ? take("reversibility", triedOf(reversibility))
      : undefined;
  const unblocks = take("unblocks", mapOutcome(text("unblocks"), unblocksOf));
  const onSilence = take("default", mapOutcome(text("default"), defaultOf));

  if (
    question === undefined ||
    category === undefined ||
    options === undefined ||
    evidence === undefined ||
    recommendation === undefined ||
    tests === undefined ||
    reversibility === undefined ||
    unblocks === undefined ||
    onSilence === undefined ||
    (researchFirst && tried === undefined)
  ) {
    return { missing };
  }
  return {
    brief: {
      question,
      category,
      options,
      evidence,
      recommendation,
      tests,
      reversibility,
      ...(tried === undefined ? {} : { tried }),
      unblocks,
      default: onSilence,
    },
  };
}

/** The answer a parse makes of a section's text, or the reason the section already failed. */
function mapOutcome<T, U>(
  outcome: Outcome<T>,
  parse: (value: T) => Outcome<U>,
): Outcome<U> {
  return "reason" in outcome ? outcome : parse(outcome.value);
}
