import { outcomeSection } from "../idea/index.js";
import type { FileSystem } from "../runtime/index.js";
import { LOCAL_ENVIRONMENT } from "./clearance.js";
import type { OutcomeRecords } from "./outcome-records.js";
import { environments, readOverlay } from "./overlay.js";
import { lines, type Judge } from "./proof.js";

export const RUN_GATE_FLAG = "proof-run-gate";

export interface FailedRun {
  flag: string;
  path: string;
  result: string;
}

export type FailedRuns = Map<string, FailedRun>;

const RUN_REFUSAL = /: shared run .+ failed, because /;

export async function runGateOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(LOCAL_ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, LOCAL_ENVIRONMENT);
  return overlay.features[RUN_GATE_FLAG] === true;
}

export async function failedRuns(repo: OutcomeRecords): Promise<FailedRuns> {
  const found: FailedRuns = new Map();
  for (const record of await repo.list()) {
    const section = outcomeSection(await repo.source(record));
    if (section === undefined) {
      continue;
    }
    const fields = lines(section);
    const run = fields.get("Run");
    const flag = fields.get("Flag");
    const result = fields.get("Result");
    if (
      run === undefined ||
      run === "" ||
      flag === undefined ||
      fields.get("Kind") !== "verification" ||
      (result !== "refuted" && result !== "inconclusive") ||
      found.has(run)
    ) {
      continue;
    }
    found.set(run, { flag, path: record.path, result });
  }
  return found;
}

export function withRunGate(judge: Judge, failed: FailedRuns): Judge {
  return (path, fields) => {
    const run = fields.get("Run");
    const failure = run === undefined ? undefined : failed.get(run);
    if (run !== undefined && failure !== undefined) {
      return `${path}: shared run ${run} failed, because ${failure.flag} is ${failure.result} in ${failure.path}; run each flag again under a new run name`;
    }
    return judge(path, fields);
  };
}

export function isRunRefusal(reason: string): boolean {
  return RUN_REFUSAL.test(reason);
}
