import type { Terminal, TerminalError, Terminals } from "../terminal/index.js";
import { HarnessCliError } from "./harness-cli.js";

const ATTENDED = "kore-attended";

function messageOf(error: TerminalError): string {
  const { message, hint } = error.error;
  return hint === undefined ? message : `${message} (${hint})`;
}

export class AttendedTerminal {
  constructor(private readonly terminals: Pick<Terminals, "list" | "send">) {}

  async attendedPane(): Promise<string | undefined> {
    const listed = await this.terminals.list({ labels: { [ATTENDED]: "1" } });
    if ("error" in listed) {
      throw new HarnessCliError(messageOf(listed));
    }
    const agents: Terminal[] = listed.filter(
      (terminal) => terminal.state === "live" && terminal.status !== undefined,
    );
    if (agents.length > 1) {
      const ids = agents.map((terminal) => terminal.id).join(", ");
      throw new HarnessCliError(
        `${agents.length} live agent terminals are labelled ${ATTENDED}=1 (${ids}), so the notice has no one attended terminal. Label all but one ${ATTENDED}=0 with hc label <id> ${ATTENDED}=0, so exactly one is ${ATTENDED}=1.`,
      );
    }
    return agents[0]?.id;
  }

  async send(pane: string, body: string): Promise<string | undefined> {
    const sent = await this.terminals.send(pane, body);
    return "error" in sent ? messageOf(sent) : undefined;
  }
}
