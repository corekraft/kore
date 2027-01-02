import { join } from "node:path";
import type { FileSystem } from "../runtime/index.js";
import type { PushedMerge } from "./report.js";

const DAY_FILE = /^\d{4}-\d{2}-\d{2}\.tsv$/;
const FIELDS = 5;
const REQUEST_OUTCOMES = new Set(["reader", "login"]);
const REFUSED_OUTCOME = "refused";
const FIX =
  "Set KORE_GH_CALL_LOG to the directory that the gh wrapper writes, or pass --log <dir>, then rerun `harness merge-time requests`.";

export class CallLogError extends Error {}

export interface CallLogRead {
  times: number[];
  malformed: number;
}

export interface MergeRequests {
  number: number;
  requests: number | null;
}

export interface RequestReport {
  merges: MergeRequests[];
  sum: number;
  notKnown: number;
  malformed: number;
}

export function parseCallLog(text: string): CallLogRead {
  const times: number[] = [];
  let malformed = 0;
  for (const line of text.split("\n")) {
    if (line === "") {
      continue;
    }
    const fields = line.split("\t");
    const at = Date.parse(fields[0] ?? "");
    const outcome = fields[1] ?? "";
    if (fields.length !== FIELDS || !Number.isFinite(at)) {
      malformed += 1;
    } else if (REQUEST_OUTCOMES.has(outcome)) {
      times.push(at);
    } else if (outcome !== REFUSED_OUTCOME) {
      malformed += 1;
    }
  }
  return { times, malformed };
}

export function requestsOf(
  merge: PushedMerge,
  times: readonly number[],
): number | null {
  const start = Date.parse(merge.pushedAt);
  const end = Date.parse(merge.mergedAt);
  let count = 0;
  for (const at of times) {
    if (at > start && at <= end) {
      count += 1;
    }
  }
  return count === 0 ? null : count;
}

export function requestReport(
  merges: readonly PushedMerge[],
  read: CallLogRead,
): RequestReport {
  const rows = merges.map((merge) => ({
    number: merge.number,
    requests: requestsOf(merge, read.times),
  }));
  const known = rows.flatMap((row) =>
    row.requests === null ? [] : [row.requests],
  );
  return {
    merges: rows,
    sum: known.reduce((total, count) => total + count, 0),
    notKnown: rows.length - known.length,
    malformed: read.malformed,
  };
}

export async function readCallLog(
  fs: Pick<FileSystem, "readdir" | "readFile">,
  dir: string,
): Promise<CallLogRead> {
  const times: number[] = [];
  let malformed = 0;
  try {
    const days = (await fs.readdir(dir)).filter((name) => DAY_FILE.test(name));
    for (const day of days.sort()) {
      const parsed = parseCallLog(await fs.readFile(join(dir, day)));
      for (const at of parsed.times) {
        times.push(at);
      }
      malformed += parsed.malformed;
    }
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    throw new CallLogError(
      `cannot read the call log at \`${dir}\`: ${cause}. ${FIX}`,
    );
  }
  return { times, malformed };
}
