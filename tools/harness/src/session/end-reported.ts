import type { CliDeps } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import { hcMessage, terminalsFor } from "./backend.js";
import { killIfLive, settleEnded } from "./end-on-hc.js";
import type { SessionRegistry } from "./registry.js";

async function end(
  terminals: Terminals,
  name: string,
  id: string,
): Promise<string | undefined> {
  const target = await terminals.get(id);
  if ("error" in target) {
    return target.error.kind === "not-found" ? undefined : hcMessage(target);
  }
  if (target.labels["kore-session"] !== name) {
    return `Terminal ${id} is not labelled kore-session=${name}, so it was left alone`;
  }
  const killing = await killIfLive(terminals, name, target);
  if (killing !== undefined) {
    return killing.error;
  }
  const removed = await terminals.remove(id);
  return "error" in removed && removed.error.kind !== "not-found"
    ? hcMessage(removed)
    : undefined;
}

export async function endReported(
  deps: CliDeps,
  registry: Pick<SessionRegistry, "read" | "write">,
  name: string,
): Promise<string | undefined> {
  const record = await registry.read(name);
  if (
    record?.terminal === undefined ||
    record.reportSeq === undefined ||
    record.closedAt !== undefined
  ) {
    return undefined;
  }
  const { terminal } = record;
  const problem = await end(terminalsFor(deps), name, terminal);
  if (problem !== undefined) {
    return `${problem.replace(/\.$/, "")}. End it by hand: hc kill ${terminal}, then hc rm ${terminal}.`;
  }
  await settleEnded(registry, deps.clock, name);
  return undefined;
}
