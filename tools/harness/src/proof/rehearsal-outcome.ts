import { join } from "node:path";
import type { Run } from "../evidence/index.js";
import type { FileSystem } from "../runtime/index.js";
import type { OfflineRender } from "./offline-render.js";
import {
  buildRehearsalRecord,
  type RehearsalRecord,
} from "./rehearsal-record.js";
import {
  compareRenders,
  renderVariance,
  type RenderComparison,
  type RenderDifference,
} from "./render-compare.js";

export const EVIDENCE_DIRECTORY = ".kore/rehearsal";

export interface VerdictInput {
  flag: string;
  head: string;
  runs: readonly Run[];
  off: string;
  main: string;
  mainAgain: string;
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

export function describeDifference({
  object,
  path,
  change,
}: RenderDifference): string {
  const where =
    object.namespace === ""
      ? object.name
      : `${object.namespace}/${object.name}`;
  const subject = `${object.kind} ${where}`;
  if (change === "text") {
    return `${subject} differs outside its field values`;
  }
  if (path === null) {
    return `${subject} is ${change}`;
  }
  return `${subject} at ${path === "" ? "the top level" : path} is ${change}`;
}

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
  for (const difference of comparison.mainDifferences) {
    failures.push(
      `the two renders of main differ: ${describeDifference(difference)}`,
    );
  }
  for (const difference of comparison.differences) {
    failures.push(
      `flag-off render differs from main: ${describeDifference(difference)}`,
    );
  }
  if (!on.ok) {
    failures.push(`flag-on render failed: ${on.reason}`);
  }
  return failures;
}

export async function recordVerdict(
  fs: Pick<FileSystem, "writeFile">,
  root: string,
  input: VerdictInput,
): Promise<Verdict> {
  const { flag, head, runs, on } = input;
  const variance = renderVariance(input.main, input.mainAgain);
  const comparison = compareRenders(input.off, input.main, variance);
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
