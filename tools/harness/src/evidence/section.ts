// The Evidence section of a pull request body, and where it sits in the body (ADR 0195).
import { createHash } from "node:crypto";
import type { RecordedOutcome } from "../outcome/index.js";
import { inlineCode, mermaid, renderOutput } from "./output.js";
import { missingCommandOf, type ProofVerdict } from "./proof.js";

/** One named command the section records: its exit code and its output. */
export interface Run {
  command: string;
  code: number;
  output: string;
}

/** One named test run at the merge base, with what its result proves (see proof.ts). */
export type ProofRun = Run & { verdict: ProofVerdict };

/** The named tests run at the merge base: the base, the test files applied to it, and each test's run. */
export interface Proof {
  base: string;
  applied: readonly string[];
  runs: readonly ProofRun[];
}

export const DIAGRAM_SKIP =
  "Skipped: this profile needs no diagram, and none was given (ADR 0195).";
export const PROOF_SKIP =
  "Skipped: no `--test` was given, so harness pr evidence ran no test at the merge base (ADR 0195).";
/** The stated Proof line of a docs-only change, which asserts no behaviour that a test could prove (ADR 0195, #2405). */
export const NO_PROOF_SKIP =
  "Skipped: a docs-only change asserts no behaviour, so no test proves it, and full.yml runs kb-check --strict, dispatched once per landing by harness queue merge (ADR 0195).";

const VERDICT_PHRASE: Record<Exclude<ProofVerdict, "not-run">, string> = {
  "no-match": " and matched no test, so it does not prove the change.",
  proves: ", so it proves the change.",
  passes: ", so it does not prove the change.",
  "not-enough":
    " only on a missing import or module, which is not enough to prove the change.",
};

function lineOf(run: ProofRun, base: string): string {
  if (run.verdict === "not-run") {
    return `${inlineCode(run.command)} could not run at the merge base: ${inlineCode(missingCommandOf(run))} (exit ${run.code}). Its assertions never ran, so it does not prove the change.`;
  }
  return `${inlineCode(run.command)} exits ${run.code} at the merge base ${inlineCode(base)}${VERDICT_PHRASE[run.verdict]}`;
}

export const MAX_LISTED_TEST_FILES = 50;

function listedTestFiles(applied: readonly string[]): string {
  const listed = applied
    .slice(0, MAX_LISTED_TEST_FILES)
    .map((file) => inlineCode(file))
    .join(", ");
  const hidden = applied.length - MAX_LISTED_TEST_FILES;
  return hidden > 0 ? `${listed}, and ${hidden} more` : listed;
}

function renderProof({ base, applied, runs }: Proof): string[] {
  const files =
    applied.length === 0
      ? `No test file changed, so each named test runs unchanged at the merge base ${inlineCode(base)}.`
      : `Test files applied at the merge base ${inlineCode(base)}: ${listedTestFiles(applied)}.`;
  return [
    files,
    ...runs.map((run) => `${lineOf(run, base)}\n\n${renderOutput(run.output)}`),
  ];
}

/** A live proof's recorded kore-vps outcome: the idea it is on, each field it was recorded with, and its summary. */
function renderOutcome(outcome: RecordedOutcome): string {
  const fields: [string, string | undefined][] = [
    ["Flag", outcome.flag],
    ["Environment", outcome.environment],
    ["Result", outcome.result],
    ["Kind", outcome.kind],
    ["Source", outcome.source],
    ["Evidence", outcome.evidence],
    ["Recorded", outcome.recorded],
  ];
  return [
    `Recorded on idea ${outcome.idea} (${inlineCode(outcome.path)}), a live proof on kore-vps:`,
    "",
    ...fields.flatMap(([name, value]) =>
      value === undefined || value === ""
        ? []
        : [`- ${name}: ${inlineCode(value)}`],
    ),
    ...(outcome.summary === "" ? [] : ["", outcome.summary]),
  ].join("\n");
}

/** The Proof part's blocks: the named tests, else a live proof's recorded outcome, else the decision's brief, else the stated skip. */
function proofBlocksOf(
  proof: Proof | undefined,
  brief: number | undefined,
  proofSkip: string,
  outcome: RecordedOutcome | undefined,
): string[] {
  if (proof !== undefined) {
    return renderProof(proof);
  }
  if (outcome !== undefined) {
    return [renderOutcome(outcome)];
  }
  if (brief !== undefined) {
    return [`Brief: #${brief}, the decision this change is made under.`];
  }
  return [proofSkip];
}

/** The parts a profile asks the section to carry; each absent part is written as its stated skip. */
export interface Parts {
  head: string;
  runs: readonly Run[];
  /** The Mermaid diagram the writer supplied, written as given; absent for the Diagram skip line. */
  diagram?: string;
  /** The stated line for an absent Diagram part. */
  diagramSkip?: string;
  /** The named tests run at the merge base; absent for the brief or the Proof skip line. */
  proof?: Proof;
  /** The issue a decision profile names as its brief, written in the Proof part. */
  brief?: number;
  /** The recorded kore-vps outcome a live proof names, written in the Proof part (liveProofOf, profile.ts). */
  outcome?: RecordedOutcome;
  /** The stated line for an absent Proof part. */
  proofSkip?: string;
}

/**
 * The Evidence section for one head commit: the Run part, the Diagram part, and the Proof part.
 * The Diagram part is the writer's Mermaid, or its stated skip. The Proof part is the named tests
 * at the merge base when one is given, else the decision's brief, else its stated skip.
 */
export function renderSection({
  head,
  runs,
  diagram,
  diagramSkip = DIAGRAM_SKIP,
  proof,
  brief,
  outcome,
  proofSkip = PROOF_SKIP,
}: Parts): string {
  const blocks = [
    "## Evidence",
    `Head: ${inlineCode(head)}`,
    "### Run",
    ...runs.map(
      (run) =>
        `${inlineCode(run.command)} exits ${run.code}\n\n${renderOutput(run.output)}`,
    ),
    "### Diagram",
    diagram === undefined ? diagramSkip : mermaid(diagram),
    "### Proof",
    ...proofBlocksOf(proof, brief, proofSkip, outcome),
  ];
  return `${blocks.join("\n\n")}\n`;
}

/**
 * The digest of a section's text as the body holds it: the splice writes its lines without the
 * final newline, so that is what is hashed. Any change to the section changes the digest, and
 * the kore/evidence status carries it.
 */
export function digestOf(section: string): string {
  const text = section.replace(/\n$/, "");
  return `sha256:${createHash("sha256").update(text, "utf8").digest("hex")}`;
}

const SAFETY = /^\s*Safety pattern:/i;
const DECLARATION =
  /^\s*((Refs|Closes)\s+#\d+|Idea:|Expand step:|Safety pattern:)/i;
const EVIDENCE = /^## Evidence\s*$/;

/** Whether a body ends in a declaration: a Safety pattern line the precheck will read. */
export function hasDeclaration(body: string): boolean {
  return body.split("\n").some((line) => SAFETY.test(line));
}

/**
 * The Evidence section a body holds, as spliceSection wrote it: from its heading up to the blank
 * line before the declaration lines, without the blank lines at its end. Its digest is what the
 * kore/evidence status carries. Undefined when the body has no Evidence section, or no Safety
 * pattern line to read it before.
 */
export function sectionIn(body: string): string | undefined {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  let safety = -1;
  for (let i = 0; i < lines.length; i++) {
    if (SAFETY.test(lines[i] ?? "")) {
      safety = i;
    }
  }
  if (safety < 0) {
    return undefined;
  }
  let start = safety;
  while (start > 0 && DECLARATION.test(lines[start - 1] ?? "")) {
    start--;
  }
  const at = lines.slice(0, start).findIndex((line) => EVIDENCE.test(line));
  if (at < 0) {
    return undefined;
  }
  let end = at + 1;
  while (end < start && !(lines[end] ?? "").startsWith("## ")) {
    end++;
  }
  const section = lines.slice(at, end);
  while (section.length > 0 && (section.at(-1) ?? "").trim() === "") {
    section.pop();
  }
  return section.join("\n");
}

/**
 * The body with the section in it, before its declaration lines, so the Safety pattern
 * line stays last. An earlier Evidence section is replaced, never duplicated. A body with no
 * Safety pattern line is refused: there is no declaration to place the section before.
 */
export function spliceSection(
  body: string,
  section: string,
): { body: string } | { error: string } {
  const lines = body.split("\n");
  let safety = -1;
  for (let i = 0; i < lines.length; i++) {
    if (SAFETY.test(lines[i] ?? "")) {
      safety = i;
    }
  }
  if (safety < 0) {
    return {
      error:
        "The PR body has no Safety pattern line, so there is no declaration to place the Evidence section before. Open the PR with harness pr open, which writes one.",
    };
  }
  let start = safety;
  while (start > 0 && DECLARATION.test(lines[start - 1] ?? "")) {
    start--;
  }
  const before = lines.slice(0, start);
  const at = before.findIndex((line) => EVIDENCE.test(line));
  if (at >= 0) {
    let end = at + 1;
    while (end < before.length && !(before[end] ?? "").startsWith("## ")) {
      end++;
    }
    before.splice(at, end - at);
  }
  while (before.length > 0 && (before.at(-1) ?? "").trim() === "") {
    before.pop();
  }
  const head = before.length === 0 ? [] : [...before, ""];
  const declaration = lines.slice(start, safety + 1);
  const tail = lines.slice(safety + 1);
  return {
    body: [
      ...head,
      ...section.replace(/\n$/, "").split("\n"),
      "",
      ...declaration,
      ...tail,
    ].join("\n"),
  };
}
