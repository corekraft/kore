import { join } from "node:path";
import type { Run } from "../evidence/index.js";
import type { FileSystem } from "../runtime/index.js";
import type { OfflineRender } from "./offline-render.js";
import {
  buildRehearsalRecord,
  type RehearsalRecord,
} from "./rehearsal-record.js";
import { compareRenders, type RenderComparison } from "./render-compare.js";

export const EVIDENCE_DIRECTORY = ".kore/rehearsal";

export interface VerdictInput {
  flag: string;
  head: string;
  runs: readonly Run[];
  off: string;
  main: string;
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
