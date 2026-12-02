import type { Terminal } from "../terminal/index.js";

export type Reach = "parent" | "child" | "sibling";

export const GROUP_LABEL = "group";

export function reachOf(caller: Terminal, target: Terminal): Reach | undefined {
  if (target.id === caller.id) {
    return undefined;
  }
  if (target.id === caller.parent) {
    return "parent";
  }
  if (target.parent === caller.id) {
    return "child";
  }
  const group = caller.labels[GROUP_LABEL];
  return group !== undefined && target.labels[GROUP_LABEL] === group
    ? "sibling"
    : undefined;
}
