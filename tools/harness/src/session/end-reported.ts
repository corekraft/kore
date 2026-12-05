import type { CliDeps } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import { hcMessage, terminalsFor } from "./backend.js";
import { killIfLive, notOurs, settleEnded } from "./end-on-hc.js";
import type { SessionRegistry } from "./registry.js";

function byHand(problem: string, id: string): string {
  return `${problem.replace(/\.$/, "")}. End it by hand: hc kill ${id}, then hc rm ${id}.`;
}

async function end(
  terminals: Terminals,
  name: string,
  id: string,
): Promise<string | undefined> {
  const target = await terminals.get(id);
  if ("error" in target) {
    return target.error.kind === "not-found"
      ? undefined
      : `Terminal ${id} could not be read, so it was left alone: ${hcMessage(target)}`;
  }
  const label = target.labels["kore-session"];
  if (label !== name) {
    return `Terminal ${id} is labelled kore-session=${label ?? "none"}, not ${name}, so it was left alone. \`hc ls\` shows whose it is; delete .kore/state/sessions/${name}.json to clear this stale record.`;
  }
  const foreign = notOurs(terminals, name, target);
  if (foreign !== undefined) {
    return foreign;
  }
  const killing = await killIfLive(terminals, name, target);
  if (killing !== undefined) {
    return byHand(killing.error, id);
  }
  const removed = await terminals.remove(id);
  return "error" in removed && removed.error.kind !== "not-found"
    ? byHand(hcMessage(removed), id)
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
  const problem = await end(terminalsFor(deps), name, record.terminal);
  if (problem !== undefined) {
    return problem;
  }
  await settleEnded(registry, deps.clock, name);
  return undefined;
}
