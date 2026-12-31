import { checkProcessKillTarget } from "./guard-process-kill.js";
import type { ProcessTable } from "./guard-process-table.js";

export function table(
  names: Map<number, string>,
  ancestors: readonly number[],
): ProcessTable {
  return {
    nameOf: (pid) => names.get(pid),
    ancestorsOfSession: () => ancestors,
  };
}

export const madeUp = table(
  new Map([
    [1127, "systemd"],
    [4242, "node"],
    [9001, "claude"],
  ]),
  [9001, 1127, 1],
);

export const rule = (command: string) =>
  checkProcessKillTarget(command, madeUp)?.rule;

export const WAY =
  "Instead, run `hc kill <own terminal>` to stop one of your own terminals, or run `kill <pid>` with a pid that you started, after you read its command line with `ps -p <pid> -o args=`. If you do not know the pid, ask your lead.";
