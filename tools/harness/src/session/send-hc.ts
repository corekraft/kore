import type { CliDeps, CommandContext } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import { hcMessage } from "./backend.js";
import { recordTerminalEvent } from "./hc-ledger.js";
import { FAILED, fail } from "./output.js";
import type { SessionRecord } from "./registry.js";
import { reachOf } from "./send-hc-reach.js";

export interface SentOnHc {
  terminal: string;
  unrecorded: string | undefined;
}

export async function sendOnHc(
  deps: CliDeps,
  terminals: Terminals,
  record: SessionRecord,
  message: string,
): Promise<SentOnHc | { error: string }> {
  const { name } = record;
  const self = terminals.self();
  if (self === undefined) {
    return {
      error: `Not inside an hc terminal (HC_TERMINAL_ID is unset), so session send to ${name} was not sent. Run it from an hc terminal.`,
    };
  }
  const caller = await terminals.get(self);
  if ("error" in caller) {
    return { error: `Session ${name}: ${hcMessage(caller)}` };
  }
  const target = await terminals.get(record.terminal ?? "");
  if ("error" in target) {
    return { error: `Session ${name}: ${hcMessage(target)}` };
  }
  const reach = reachOf(caller, target);
  if (reach === undefined) {
    return {
      error: `Session ${name} is on terminal ${target.id}, which is not reachable from ${self} (not its parent, a child, or a sibling in its group), so nothing was sent.`,
    };
  }
  if (reach === "parent" && target.status === undefined) {
    return {
      error: `Session ${name}'s parent ${target.id} reports no status, so it is not an agent (a shell): a message would be typed into that shell, so nothing was sent. Its report reaches it as a file, through session report.`,
    };
  }
  const sent = await terminals.send(target.id, message);
  if ("error" in sent) {
    return {
      error: `Session ${name} was not confirmed: ${hcMessage(sent)}. Nothing was resent. Read the terminal with hc read ${target.id} before sending again.`,
    };
  }
  const unrecorded = await recordTerminalEvent(deps, {
    kind: "session.send",
    pane: target.id,
    agent: name,
    ...(caller.labels["role"] === undefined
      ? {}
      : { senderRole: caller.labels["role"] }),
    ...(caller.labels["kore-session"] === undefined
      ? {}
      : { senderName: caller.labels["kore-session"] }),
  });
  return { terminal: target.id, unrecorded };
}

export async function sendHcCommand(
  context: CommandContext,
  terminals: Terminals,
  record: SessionRecord,
  message: string,
): Promise<number> {
  const { json, deps } = context;
  const sent = await sendOnHc(deps, terminals, record, message);
  if ("error" in sent) {
    return fail(deps, json, FAILED, sent.error);
  }
  if (sent.unrecorded !== undefined) {
    deps.stderr(
      `Sent, but the session.send event was not recorded: ${sent.unrecorded}.\n`,
    );
  }
  deps.stdout(
    json
      ? `${JSON.stringify({ name: record.name, terminal: sent.terminal, sent: true })}\n`
      : `Sent to ${record.name} (${sent.terminal}).\n`,
  );
  return 0;
}
