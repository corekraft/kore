import type { CliDeps } from "../runtime/index.js";
import { terminalsFor } from "./backend.js";
import { sessionNameError } from "./names.js";
import { SessionRegistry, type SessionRecord } from "./registry.js";
import { readSettledOnce } from "./wait-hc.js";

export interface SessionWaitTarget {
  readonly name: string;
  readonly record: SessionRecord;
  readonly registry: SessionRegistry;
}

export type OpenedTarget =
  { target: SessionWaitTarget } | { usage: string } | { error: string };

export async function openSessionTarget(
  deps: CliDeps,
  name: string,
): Promise<OpenedTarget> {
  const nameError = sessionNameError(name);
  if (nameError !== undefined) {
    return { usage: nameError };
  }
  const registry = await SessionRegistry.open(deps);
  const record = await registry.read(name);
  if (record === undefined) {
    return {
      error: `No session named ${name} was spawned by this tool; start it with \`session spawn\`.`,
    };
  }
  return { target: { name, record, registry } };
}

export async function settleSessionTarget(
  deps: CliDeps,
  target: SessionWaitTarget,
): Promise<"pending" | { outcome: "done" | "blocked" } | { error: string }> {
  const settled = await readSettledOnce(
    deps,
    terminalsFor(deps),
    target.registry,
    target.record,
  );
  if (settled === undefined) {
    return "pending";
  }
  if ("error" in settled) {
    return settled;
  }
  return { outcome: settled.outcome };
}
