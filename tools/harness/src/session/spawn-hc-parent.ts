import type { Terminals } from "../terminal/index.js";
import { hcMessage } from "./backend.js";

export const DELIVERY_LABEL = "kore-delivery";

export interface Parent {
  parent: string;
  delivery: boolean;
}

const NONE =
  "No live terminal is labelled kore-delivery=1, so the session has no parent. Run session spawn from an hc terminal, or label the delivery terminal: hc label <id> kore-delivery=1.";

export async function resolveParent(
  terminals: Terminals,
): Promise<Parent | { error: string }> {
  const self = terminals.self();
  if (self !== undefined) {
    const caller = await terminals.get(self);
    if ("error" in caller) {
      return { error: hcMessage(caller) };
    }
    return { parent: self, delivery: caller.labels[DELIVERY_LABEL] === "1" };
  }
  const listed = await terminals.list({ labels: { [DELIVERY_LABEL]: "1" } });
  if ("error" in listed) {
    return { error: hcMessage(listed) };
  }
  const live = listed.filter((terminal) => terminal.state === "live");
  const [only] = live;
  if (only === undefined) {
    return { error: NONE };
  }
  if (live.length > 1) {
    const ids = live.map((terminal) => terminal.id).join(", ");
    return {
      error: `${live.length} live terminals are labelled kore-delivery=1 (${ids}), so the session has no one parent. Label all but one kore-delivery=0 with hc label <id> kore-delivery=0, so exactly one is kore-delivery=1.`,
    };
  }
  return { parent: only.id, delivery: true };
}
