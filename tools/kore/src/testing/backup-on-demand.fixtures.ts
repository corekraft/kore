import { vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner, RunResult } from "../runtime/index.js";
import type { FreshnessRecord } from "../cluster/index.js";

export const CONTEXT = "k3d-kore-local";
export const NAMESPACE = "kore-backup";
export const JOB = "kore-backup-daily-manual-20261212093000";
export const NOW = new Date("2026-12-12T09:30:00.000Z");
export const OLD_TIME = "2026-12-12T03:30:00.000Z";
export const NEW_TIME = "2026-12-12T09:31:00.000Z";
const DIGEST = "ab12cd34".repeat(8);

export function repository(
  features: Record<string, boolean> = { "database-backups": true },
): Repository {
  return {
    environment: { name: "vps", kubeContext: CONTEXT, features },
    backupFacts: {
      targetKind: "off-host",
      services: {
        undercurrent: { hasData: true, backedUpDatabases: ["undercurrent"] },
        leads: { hasData: true, backedUpDatabases: ["leads"] },
      },
    },
  } as unknown as Repository;
}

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

export function timing() {
  return {
    now: () => NOW,
    sleep: vi.fn(async () => undefined),
    waitMs: 60_000,
    pollMs: 10_000,
  };
}

export function started(run: { mock: { calls: unknown[][] } }): boolean {
  return run.mock.calls.some((call) => {
    const args = call[1];
    return Array.isArray(args) && args.includes("create");
  });
}
