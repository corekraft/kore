import {
  LOCAL_ENVIRONMENT,
  parseCharts,
  renderCharts,
  type RecordedChart,
} from "../flag/index.js";
import { IdeaError, type IdeaRecord, type NewIdea } from "../idea/index.js";
import { parseRun } from "./run.js";

export const OUTCOME_KINDS = ["experiment", "usage", "verification"] as const;
export const OUTCOME_SOURCES = [
  "live-run",
  "journal",
  "eval-history",
  "comparison",
  "owner-waiver",
  "release-gate-clearance",
  "platform-window",
] as const;
export const LOCK_KINDS = ["main", "release"] as const;
export const RESULTS = ["confirmed", "refuted", "inconclusive"] as const;
export type Result = (typeof RESULTS)[number];

export interface Provenance {
  build: string;
  wiring: string;
  path: string;
}

export interface Outcome {
  kind: (typeof OUTCOME_KINDS)[number];
  source: (typeof OUTCOME_SOURCES)[number];
  result: Result;
  evidence: string;
  summary: string;
  flag?: { name: string; environment: string };
  run?: string;
  lock?: { kind: (typeof LOCK_KINDS)[number]; charts: RecordedChart[] };
  provenance?: Provenance;
}

export const labelFor = (result: Result) => `outcome:${result}`;

export const markerFor = (record: IdeaRecord) =>
  `<!-- harness outcome idea ${record.number} -->`;

function choice<T extends string>(
  flag: string,
  allowed: readonly T[],
  value: string | undefined,
): T {
  if (value === undefined || value.trim() === "") {
    throw new IdeaError(
      `Missing --${flag}; pass one of ${allowed.join(", ")}.`,
    );
  }
  const found = allowed.find((a) => a === value.trim());
  if (found === undefined) {
    throw new IdeaError(
      `--${flag} "${value}" is not recognised; use one of ${allowed.join(", ")}.`,
    );
  }
  return found;
}

function text(flag: string, value: string | undefined, hint: string): string {
  const trimmed = (value ?? "").trim();
  if (trimmed === "") {
    throw new IdeaError(`Missing --${flag}; ${hint}.`);
  }
  return trimmed;
}

export function parseOutcome(options: {
  kind?: string | undefined;
  source?: string | undefined;
  result?: string | undefined;
  evidence?: string | undefined;
  summary?: string | undefined;
  flag?: string | undefined;
  environment?: string | undefined;
  lock?: string | undefined;
  charts?: string | undefined;
  run?: string | undefined;
}): Outcome {
  const kind = choice("kind", OUTCOME_KINDS, options.kind);
  const source = choice("source", OUTCOME_SOURCES, options.source);
  if (source === "platform-window") {
    throw new IdeaError(
      "--source platform-window is written by the platform's activation window for an app flag, never by harness outcome record; a platform flag takes a live-run or an owner-waiver.",
    );
  }
  const result = choice("result", RESULTS, options.result);
  const evidence = text(
    "evidence",
    options.evidence,
    "name the run, journal entry, eval record or comparison it was measured on",
  ).replace(/\s+/g, " ");
  const summary = text(
    "summary",
    options.summary,
    "state what was observed against the idea's expected outcome",
  );
  if (summary.includes("<!--") || options.evidence?.includes("<!--") === true) {
    throw new IdeaError(
      "--summary and --evidence must not contain an HTML comment; it could forge the marker that tells a rerun the outcome is posted, so reword it.",
    );
  }
  if (/^- [A-Za-z]+:/m.test(summary)) {
    throw new IdeaError(
      '--summary must not start a line with "- Name:"; it could override a recorded field such as Flag or Result, so reword it.',
    );
  }
  if (/^#/m.test(summary)) {
    throw new IdeaError(
      "--summary must not start a line with #; it would open a new section in the idea, so reword it.",
    );
  }
  if (source === "owner-waiver") {
    requireWaiver(kind, evidence);
  }
  const run = parseRun(kind, source, options.flag, options.run);
  const flag =
    source === "release-gate-clearance"
      ? parseClearanceFlag(kind, result, options.flag, options.environment)
      : parseFlag(kind, source, options.flag, options.environment);
  const lock = parseLock(source, flag, options.lock, options.charts);
  return { kind, source, result, evidence, summary, ...flag, ...run, ...lock };
}

function parseClearanceFlag(
  kind: Outcome["kind"],
  result: Result,
  name: string | undefined,
  environment: string | undefined,
): Pick<Outcome, "flag"> {
  if (kind !== "verification" || result !== "confirmed") {
    throw new IdeaError(
      `--source release-gate-clearance clears a flag only on --kind verification --result confirmed (got ${kind} with ${result}).`,
    );
  }
  const parsed = parseFlag("verification", "live-run", name, environment);
  if (parsed.flag === undefined) {
    throw new IdeaError(
      "--source release-gate-clearance needs --flag and --environment local, the local proof it clears.",
    );
  }
  if (parsed.flag.environment !== LOCAL_ENVIRONMENT) {
    throw new IdeaError(
      `--source release-gate-clearance records local proof, so --environment must be local (got ${parsed.flag.environment}).`,
    );
  }
  return parsed;
}

function parseLock(
  source: Outcome["source"],
  flag: Pick<Outcome, "flag">,
  kindOption: string | undefined,
  chartsOption: string | undefined,
): Pick<Outcome, "lock"> {
  const given = [kindOption, chartsOption].map((v) => (v ?? "").trim());
  if (given.every((v) => v === "")) {
    return {};
  }
  for (const [name, value, other] of [
    ["lock", given[0], "charts"],
    ["charts", given[1], "lock"],
  ] as const) {
    if (value === "") {
      throw new IdeaError(
        `Missing --${name}; a chart lock outcome names both --lock and --charts (got only --${other}).`,
      );
    }
  }
  const kind = choice("lock", LOCK_KINDS, given[0]);
  if (flag.flag === undefined) {
    throw new IdeaError(
      "--lock records the chart lock a flag proof ran on, so it needs --flag and --environment.",
    );
  }
  if (source !== "live-run") {
    throw new IdeaError(
      "--lock needs --source live-run; an owner waiver ran no charts.",
    );
  }
  const parsed = parseCharts(given[1] ?? "");
  if ("error" in parsed) {
    throw new IdeaError(
      `--charts is unusable: ${parsed.error}; pass --charts <name>=<version>@sha256:<64 hex>[; ...] from the lock the proof ran on.`,
    );
  }
  return { lock: { kind, charts: parsed.charts } };
}

const COMMENT_URL =
  /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(?:issues|pull)\/\d+#issuecomment-\d+$/;

function requireWaiver(kind: Outcome["kind"], evidence: string): void {
  if (kind !== "verification") {
    throw new IdeaError(
      `--source owner-waiver waives a live verification only; use --kind verification (got ${kind}).`,
    );
  }
  if (!COMMENT_URL.test(evidence)) {
    throw new IdeaError(
      `--evidence "${evidence}" must be the GitHub comment URL where the owner waived the live run (https://github.com/<owner>/<repo>/issues/<n>#issuecomment-<id>).`,
    );
  }
}

const FLAG_NAME = /^[a-z][a-z0-9-]*$/;

function parseFlag(
  kind: Outcome["kind"],
  source: Outcome["source"],
  name: string | undefined,
  environment: string | undefined,
): Pick<Outcome, "flag"> {
  const given = [name, environment].map((v) => (v ?? "").trim());
  if (given.every((v) => v === "")) {
    return {};
  }
  for (const [flag, value] of [
    ["flag", given[0]],
    ["environment", given[1]],
  ] as const) {
    if (value === "") {
      const other = flag === "flag" ? "environment" : "flag";
      throw new IdeaError(
        `Missing --${flag}; a flag outcome names both --flag and --environment (got only --${other}).`,
      );
    }
    if (!FLAG_NAME.test(value ?? "")) {
      throw new IdeaError(
        `--${flag} "${value}" must be lowercase letters, digits and hyphens, starting with a letter.`,
      );
    }
  }
  if (
    kind !== "verification" ||
    (source !== "live-run" && source !== "owner-waiver")
  ) {
    throw new IdeaError(
      `--flag proves a flag only on --kind verification with --source live-run or owner-waiver (got ${kind} from ${source}); a different outcome cannot activate it.`,
    );
  }
  return { flag: { name: given[0] ?? "", environment: given[1] ?? "" } };
}

export function renderSection(outcome: Outcome, date: string): string {
  return [
    "## Outcome",
    "",
    `- Result: ${outcome.result}`,
    `- Kind: ${outcome.kind}`,
    `- Source: ${outcome.source}`,
    ...(outcome.flag === undefined
      ? []
      : [
          `- Flag: ${outcome.flag.name}`,
          `- Environment: ${outcome.flag.environment}`,
        ]),
    ...(outcome.run === undefined ? [] : [`- Run: ${outcome.run}`]),
    ...(outcome.lock === undefined
      ? []
      : [
          `- Lock: ${outcome.lock.kind}`,
          `- Charts: ${renderCharts(outcome.lock.charts)}`,
        ]),
    ...(outcome.provenance === undefined
      ? []
      : [
          `- Build: ${outcome.provenance.build}`,
          `- Wiring: ${outcome.provenance.wiring}`,
          `- Path: ${outcome.provenance.path}`,
        ]),
    `- Evidence: ${outcome.evidence}`,
    `- Recorded: ${date}`,
    "",
    outcome.summary,
  ].join("\n");
}

export function followUpOf(
  record: IdeaRecord,
  result: Result,
): { slug: string; idea: NewIdea } {
  return {
    slug: `follow-up-${record.number}-${record.slug}`
      .slice(0, 60)
      .replace(/-+$/, ""),
    idea: {
      title: `Follow up: ${record.title}`,
      summary: `Follow up on idea ${record.number} after a ${result} outcome`,
      hypothesis: `After a ${result} outcome on idea ${record.number}, revisit: ${record.hypothesis}`,
      expectedOutcome: record.expectedOutcome,
      measurement: record.measurement,
      safetyPattern: record.safetyPattern,
      parent: record.number,
    },
  };
}
