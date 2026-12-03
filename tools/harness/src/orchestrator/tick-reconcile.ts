import type { Terminal, TerminalError } from "../terminal/index.js";
import { HarnessCliError } from "./harness-cli.js";
import type { Tick } from "./tick.js";
import type { Unsettled } from "./tick-unsettled.js";

const LOST = "lost with its parent";

export interface ReconcilePorts {
  unsettled: () => Promise<Unsettled[]>;
  list: () => Promise<Terminal[] | TerminalError>;
  reported: (session: Unsettled, cwd: string) => Promise<boolean>;
  block: (name: string, reason: string) => Promise<boolean>;
}

function messageOf(error: TerminalError): string {
  const { message, hint } = error.error;
  return hint === undefined ? message : `${message} (${hint})`;
}

function reasonOf(terminal: string, listed: Terminal | undefined): string {
  return listed === undefined
    ? `${LOST}: terminal ${terminal} is gone`
    : `${LOST}: terminal ${terminal} has finished`;
}

export class TickReconcile {
  constructor(
    private readonly ports: ReconcilePorts,
    private readonly main: string,
  ) {}

  async reconcile(): Promise<string[]> {
    const open = await this.ports.unsettled();
    if (open.length === 0) {
      return [];
    }
    const listed = await this.ports.list();
    if ("error" in listed) {
      throw new HarnessCliError(messageOf(listed));
    }
    const recorded: string[] = [];
    for (const session of open) {
      if (session.reportSeq > 0) {
        continue;
      }
      const terminal = listed.find((t) => t.id === session.terminal);
      if (terminal?.state === "live") {
        continue;
      }
      const cwd = terminal?.cwd ?? session.worktree ?? this.main;
      if (await this.ports.reported(session, cwd)) {
        continue;
      }
      const blocked = await this.ports.block(
        session.name,
        reasonOf(session.terminal, terminal),
      );
      if (blocked) {
        recorded.push(session.name);
      }
    }
    return recorded;
  }
}

export function reconcilingPass(
  reconcile: Pick<TickReconcile, "reconcile">,
  tick: Pick<Tick, "pass">,
): Pick<Tick, "pass"> {
  return {
    pass: async (only?: string) => {
      await reconcile.reconcile();
      return tick.pass(only);
    },
  };
}
