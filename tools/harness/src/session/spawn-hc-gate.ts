import type { CliDeps } from "../runtime/index.js";
import { hostLeaseRefusal } from "./host-lease.js";
import { FAILED, USAGE_ERROR } from "./output.js";
import { spawnLoadRefusal } from "./spawn-load.js";

export { judgeConflictRefusal } from "./spawn-judge-conflict.js";
export { judgeQueueRefusal } from "./spawn-judge-queue.js";

export interface Refusal {
  error: string;
  code: number;
}

const GROUP = /^[a-z0-9_-]{1,32}$/;
const EMPTY_FLAGS = ["role", "name"] as const;

export function emptyFlag(
  options: Record<string, string | boolean>,
): Refusal | undefined {
  const empty = EMPTY_FLAGS.find((flag) => options[flag] === "");
  return empty === undefined
    ? undefined
    : { error: `Missing --${empty}.`, code: USAGE_ERROR };
}

export function groupRefusal(
  group: string | boolean | undefined,
): Refusal | undefined {
  if (group === undefined) {
    return undefined;
  }
  return typeof group === "string" && GROUP.test(group)
    ? undefined
    : {
        error: `Invalid --group "${String(group)}". Use lowercase letters, digits, "-" and "_", at most 32 characters.`,
        code: USAGE_ERROR,
      };
}

export async function leaseRefusal(
  deps: CliDeps,
  role: string,
): Promise<Refusal | undefined> {
  if (role !== "writer") {
    return undefined;
  }
  const refused = (await hostLeaseRefusal(deps)) ?? spawnLoadRefusal(deps);
  return refused === undefined ? undefined : { error: refused, code: FAILED };
}
