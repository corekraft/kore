import type { CommandContext } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import { terminalsFor } from "./backend.js";
import { FAILED } from "./output.js";
import {
  emptyFlag,
  groupRefusal,
  judgeConflictRefusal,
  judgeQueueRefusal,
  leaseRefusal,
  type Refusal,
} from "./spawn-hc-gate.js";
import { checkRequest, type Requested } from "./spawn-check.js";
import { resolveParent, type Parent } from "./spawn-hc-parent.js";
import { reserve, type Reserved } from "./spawn-hc-place.js";

export interface Admitted {
  requested: Extract<Requested, { values: unknown }>;
  parent: Parent;
  terminals: Terminals;
  reserved: Reserved;
  group?: string;
}

export async function admit(
  context: CommandContext,
): Promise<Admitted | Refusal> {
  const { deps, options } = context;
  const empty = emptyFlag(options);
  if (empty !== undefined) {
    return empty;
  }
  const requested = await checkRequest(context);
  if ("error" in requested) {
    return requested;
  }
  const gate =
    (await leaseRefusal(deps, requested.values.role)) ??
    groupRefusal(options.group);
  if (gate !== undefined) {
    return gate;
  }
  const queue = await judgeQueueRefusal(deps, requested.values.role);
  if (queue !== undefined) {
    return queue;
  }
  const conflict = await judgeConflictRefusal(
    deps,
    requested.values.role,
    options.pr,
  );
  if (conflict !== undefined) {
    return conflict;
  }
  const terminals = terminalsFor(deps);
  const parent = await resolveParent(terminals);
  if ("error" in parent) {
    return { error: parent.error, code: FAILED };
  }
  const reserved = await reserve(
    deps,
    options,
    requested.values.name,
    requested.values.role,
  );
  if ("error" in reserved) {
    return { error: reserved.error, code: FAILED };
  }
  return {
    requested,
    parent,
    terminals,
    reserved,
    ...(typeof options.group === "string" ? { group: options.group } : {}),
  };
}
