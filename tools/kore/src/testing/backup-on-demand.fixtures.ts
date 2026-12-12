import { vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import type { FreshnessRecord } from "../cluster/index.js";

export const CONTEXT = "k3d-kore-local";
export const NAMESPACE = "kore-backup";
export const JOB = "kore-backup-daily-manual-20261212093000";
const OLD_TIME = "2026-12-12T03:30:00.000Z";
const DIGEST = "ab12cd34".repeat(8);

export function record(
  database: string,
  time: string = OLD_TIME,
): FreshnessRecord {
  return {
    database,
    manifestDigest: DIGEST,
    sizeBytes: 4096,
    time,
    uploadDigest: DIGEST,
    uploadSizeBytes: 4096,
  };
}

type Step = "jobs" | "create" | "job" | "freshness";
export type Reply = string | Error;

function stepOf(args: readonly string[]): Step {
  if (args.includes("create")) {
    return "create";
  }
  if (args.includes("configmap")) {
    return "freshness";
  }
  if (args.includes("jobs")) {
    return "jobs";
  }
  return "job";
}

function nextReply(queue: Reply[]): Reply {
  return queue.length > 1 ? (queue.shift() as Reply) : (queue[0] as Reply);
}

export function cluster(replies: Partial<Record<Step, Reply[]>>) {
  const run = vi.fn(
    async (_command: string, args: readonly string[]): Promise<RunResult> => {
      const queue = replies[stepOf(args)];
      if (queue === undefined) {
        throw new Error(`unexpected kubectl ${args.join(" ")}`);
      }
      const reply = nextReply(queue);
      if (reply instanceof Error) {
        throw reply;
      }
      return { stdout: reply, stderr: "", code: 0 };
    },
  );
  return { runner: { run } as unknown as Runner, run };
}

export const noJobs = JSON.stringify({ items: [] });

export const activeJob = (name: string) =>
  JSON.stringify({ items: [{ metadata: { name }, status: { active: 1 } }] });

export const jobWith = (...conditions: { type: string; reason?: string }[]) =>
  JSON.stringify({
    status: {
      conditions: conditions.map((condition) => ({
        status: "True",
        ...condition,
      })),
    },
  });

export const freshnessMap = (...records: FreshnessRecord[]) =>
  JSON.stringify({
    data: Object.fromEntries(
      records.map((item) => [item.database, JSON.stringify(item)]),
    ),
  });
