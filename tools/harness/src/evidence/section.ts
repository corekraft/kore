import { createHash } from "node:crypto";
import type { RecordedOutcome } from "../outcome/index.js";
import { noTestLine, noTestOf } from "./no-test.js";
import { inlineCode, mermaid, renderOutput } from "./output.js";
import { missingCommandOf, type ProofVerdict } from "./proof.js";

export interface Run {
  command: string;
  code: number;
  output: string;
}

export type ProofRun = Run & { verdict: ProofVerdict };

export interface Proof {
  base: string;
  applied: readonly string[];
  runs: readonly ProofRun[];
}

const EVIDENCE_DECISION =
  "[Every pull request carries evidence tied to its head commit](https://github.com/corekraft/kore/blob/main/docs/decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md)";

export const DIAGRAM_SKIP = `Skipped: this profile needs no diagram, and none was given (see ${EVIDENCE_DECISION}).`;
export const PROOF_SKIP = `Skipped: no \`--test\` was given, so harness pr evidence ran no test at the merge base (see ${EVIDENCE_DECISION}).`;
export const NO_PROOF_SKIP = `Skipped: a docs-only change asserts no behaviour, so no test proves it, and full.yml runs kb-check --strict, dispatched once per landing by harness queue merge (see ${EVIDENCE_DECISION}).`;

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

const PROOF_LINE_WIDTH = 500;

function withNoTest(line: string, run: Run, fails?: boolean): string {
  const why = noTestOf(run);
  return why === undefined ? line : `${line}\n\n${noTestLine(why, fails)}`;
}

function listedTestFiles(applied: readonly string[]): string {
  const listed = applied
    .slice(0, MAX_LISTED_TEST_FILES)
    .map((file) => inlineCode(file))
    .join(", ");
  const hidden = applied.length - MAX_LISTED_TEST_FILES;
  return hidden > 0 ? `${listed}, and ${hidden} more` : listed;
}

function renderProof(proof: Proof, fails?: boolean): string[] {
  const { base, applied, runs } = proof;
  const files =
    applied.length === 0
      ? `No test file changed, so each named test runs unchanged at the merge base ${inlineCode(base)}.`
      : `Test files applied at the merge base ${inlineCode(base)}: ${listedTestFiles(applied)}.`;
  return [
    files,
    ...runs.map(
      (run) =>
        `${withNoTest(lineOf(run, base), run, fails)}\n\n${renderOutput(run.output, PROOF_LINE_WIDTH)}`,
    ),
  ];
}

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

function proofBlocksOf(
  proof: Proof | undefined,
  brief: number | undefined,
  proofSkip: string,
  outcome: RecordedOutcome | undefined,
  fails: boolean | undefined,
): string[] {
  if (proof !== undefined) {
    return renderProof(proof, fails);
  }
  if (outcome !== undefined) {
    return [renderOutcome(outcome)];
  }
  if (brief !== undefined) {
    return [`Brief: #${brief}, the decision this change is made under.`];
  }
  return [proofSkip];
}

export interface Parts {
  head: string;
  runs: readonly Run[];
  diagram?: string;
  diagramSkip?: string;
  proof?: Proof;
  brief?: number;
  outcome?: RecordedOutcome;
  proofSkip?: string;
  noTestFails?: boolean | undefined;
}

export function renderSection({
  head,
  runs,
  diagram,
  diagramSkip = DIAGRAM_SKIP,
  proof,
  brief,
  outcome,
  proofSkip = PROOF_SKIP,
  noTestFails,
}: Parts): string {
  const blocks = [
    "## Evidence",
    `Head: ${inlineCode(head)}`,
    "### Run",
    ...runs.map(
      (run) =>
        `${withNoTest(`${inlineCode(run.command)} exits ${run.code}`, run, noTestFails)}\n\n${renderOutput(run.output)}`,
    ),
    "### Diagram",
    diagram === undefined ? diagramSkip : mermaid(diagram),
    "### Proof",
    ...proofBlocksOf(proof, brief, proofSkip, outcome, noTestFails),
  ];
  return `${blocks.join("\n\n")}\n`;
}

export function digestOf(section: string): string {
  const text = section.replace(/\n$/, "");
  return `sha256:${createHash("sha256").update(text, "utf8").digest("hex")}`;
}

const SAFETY = /^\s*Safety pattern:/i;
const DECLARATION =
  /^\s*((Refs|Closes)\s+#\d+|Idea:|Expand step:|Safety pattern:)/i;
const EVIDENCE = /^## Evidence\s*$/;

export function hasDeclaration(body: string): boolean {
  return body.split("\n").some((line) => SAFETY.test(line));
}

const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/;

function closesFence(line: string, open: string): boolean {
  const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
  const run = close?.[1] ?? "";
  return run[0] === open[0] && run.length >= open.length;
}

function endOfSection(
  lines: readonly string[],
  from: number,
  limit: number,
): number {
  let fence: string | undefined;
  for (let i = from; i < limit; i++) {
    const line = lines[i] ?? "";
    if (fence !== undefined) {
      if (closesFence(line, fence)) {
        fence = undefined;
      }
    } else {
      const open = FENCE_OPEN.exec(line);
      if (open !== null) {
        fence = open[1] ?? "";
      } else if (line.startsWith("## ")) {
        return i;
      }
    }
  }
  return limit;
}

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
  const end = endOfSection(lines, at + 1, start);
  const section = lines.slice(at, end);
  while (section.length > 0 && (section.at(-1) ?? "").trim() === "") {
    section.pop();
  }
  return section.join("\n");
}

interface DeclarationBounds {
  start: number;
  safety: number;
}

function declarationBoundsOf(
  lines: readonly string[],
  declaration: RegExp,
): DeclarationBounds | undefined {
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
  while (start > 0 && declaration.test(lines[start - 1] ?? "")) {
    start--;
  }
  return { start, safety };
}

const WIDE_DECLARATION =
  /^\s*((Refs|Closes)\s+#\d+|Idea:|Expand step:|Reason:|Pattern override:|No flag:|Live run:|Decision:|Safety pattern:)/i;

export function isDeclarationLine(line: string): boolean {
  return WIDE_DECLARATION.test(line) || EVIDENCE.test(line);
}

export function splitSummary(
  body: string,
): { summary: string; rest: string } | { error: string } {
  const lines = body.split("\n");
  const bounds = declarationBoundsOf(lines, WIDE_DECLARATION);
  if (bounds === undefined) {
    return {
      error:
        "The PR body has no Safety pattern line, so its summary cannot be told apart from its declaration, and nothing was edited. Add one `Safety pattern: <pattern>` line as the last line of the pull request body, for example with gh pr edit <pr> --body-file, then rerun the command that refused.",
    };
  }
  const at = lines
    .slice(0, bounds.start)
    .findIndex((line) => EVIDENCE.test(line));
  const cut = declarationAbove(lines, at < 0 ? bounds.start : at);
  return {
    summary: lines.slice(0, cut).join("\n"),
    rest: lines.slice(cut).join("\n"),
  };
}

function declarationAbove(lines: readonly string[], at: number): number {
  let cut = at;
  for (let i = at - 1; i >= 0; i--) {
    const line = lines[i] ?? "";
    if (WIDE_DECLARATION.test(line)) {
      cut = i;
    } else if (line.trim() !== "") {
      break;
    }
  }
  return cut;
}

export function spliceSection(
  body: string,
  section: string,
): { body: string } | { error: string } {
  const lines = body.split("\n");
  const bounds = declarationBoundsOf(lines, DECLARATION);
  if (bounds === undefined) {
    return {
      error:
        "The PR body has no Safety pattern line, so there is no declaration to place the Evidence section before. Open the PR with harness pr open, which writes one.",
    };
  }
  const { start, safety } = bounds;
  const before = lines.slice(0, start);
  const at = before.findIndex((line) => EVIDENCE.test(line));
  if (at >= 0) {
    const end = endOfSection(before, at + 1, before.length);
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
