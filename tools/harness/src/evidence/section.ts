// The Evidence section of a pull request body, and where it sits in the body (ADR 0195).
import { createHash } from "node:crypto";
import { inlineCode, renderOutput } from "./output.js";

/** One named command the section records: its exit code and its output. */
export interface Run {
  command: string;
  code: number;
  output: string;
}

export const DIAGRAM_SKIP =
  "Skipped: harness pr evidence does not draw the diagram yet (ADR 0195).";
export const PROOF_SKIP =
  "Skipped: harness pr evidence does not write the proof yet (ADR 0195).";

/** The Evidence section for one head commit: the Run part, then the Diagram and Proof skip lines. */
export function renderSection({
  head,
  runs,
}: {
  head: string;
  runs: readonly Run[];
}): string {
  const blocks = [
    "## Evidence",
    `Head: ${inlineCode(head)}`,
    "### Run",
    ...runs.map(
      (run) =>
        `${inlineCode(run.command)} exits ${run.code}\n\n${renderOutput(run.output)}`,
    ),
    "### Diagram",
    DIAGRAM_SKIP,
    "### Proof",
    PROOF_SKIP,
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
