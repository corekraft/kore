// The verdict of one rehearsal: the flag-off render compared with main's, each failed part named, and the evidence record written once every part has run (plan 18, Step 7; ADR 0194).
import { join } from "node:path";
import type { Run } from "../evidence/index.js";
import type { FileSystem } from "../runtime/index.js";
import type { OfflineRender } from "./offline-render.js";
import {
  buildRehearsalRecord,
  type RehearsalRecord,
} from "./rehearsal-record.js";
import { compareRenders, type RenderComparison } from "./render-compare.js";

/** Where a rehearsal's checkouts, render outputs and evidence records live: under .kore, which git ignores. */
export const EVIDENCE_DIRECTORY = ".kore/rehearsal";

export interface VerdictInput {
  flag: string;
  head: string;
  runs: readonly Run[];
  /** The flag-off render at head, and main's render, both as text. */
  off: string;
  main: string;
  /** The flag-on render at head. */
  on: OfflineRender;
  at: Date;
}

export interface Verdict {
  passed: boolean;
  failures: string[];
  record: RehearsalRecord;
  path: string;
  comparison: RenderComparison;
}

/** The part of each failed test, flag-off render or flag-on render, named in words. */
function failuresOf(
  runs: readonly Run[],
  comparison: RenderComparison,
  on: OfflineRender,
): string[] {
  const failures = runs.flatMap((run, index) =>
    run.code === 0
      ? []
      : [`test ${index + 1} failed: ${run.command} exited ${run.code}`],
  );
  if (!comparison.identical) {
    const { kind, namespace, name } = comparison.object;
    const where = namespace === "" ? name : `${namespace}/${name}`;
    failures.push(
      `flag-off render differs from main: ${kind} ${where} is ${comparison.change}`,
    );
  }
  if (!on.ok) {
    failures.push(`flag-on render failed: ${on.reason}`);
  }
  return failures;
}

/**
 * Compares the flag-off render with main's, names each failed part, and writes the record tied to
 * the head SHA. The record is written here only, so it exists only once every part has run.
 */
export async function recordVerdict(
  fs: Pick<FileSystem, "writeFile">,
  root: string,
  input: VerdictInput,
): Promise<Verdict> {
  const { flag, head, runs, on } = input;
  const comparison = compareRenders(input.off, input.main);
  const record = buildRehearsalRecord({
    flag,
    head,
    tests: [...runs],
    offRender: comparison,
    onRenderOk: on.ok,
    at: input.at,
  });
  const path = join(
    root,
    EVIDENCE_DIRECTORY,
    `${flag}-${head.slice(0, 12)}.json`,
  );
  await fs.writeFile(path, `${JSON.stringify(record, null, 2)}\n`);
  const failures = failuresOf(runs, comparison, on);
  return { passed: failures.length === 0, failures, record, path, comparison };
}
