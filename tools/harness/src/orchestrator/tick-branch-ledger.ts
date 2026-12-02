import type { Ledger } from "../ledger/index.js";
import { HarnessCliError } from "./harness-cli.js";
import { TICK_ENV } from "./tick-cli.js";

export class BranchLedger {
  constructor(
    private readonly ledger: Pick<Ledger, "list" | "record">,
    private readonly now: () => string,
  ) {}

  async sent(idea: string, key: string): Promise<boolean> {
    const { events } = await this.ledger.list({
      kind: "session.send",
      idea,
    });
    return events.some((event) => event.label === key);
  }

  async record(event: {
    idea: string;
    key: string;
    writer: string;
  }): Promise<void> {
    const written = await this.ledger.record({
      source: "claude",
      kind: "session.send",
      occurredAt: this.now(),
      agent: event.writer,
      idea: event.idea,
      label: event.key,
      senderRole: TICK_ENV.KORE_ROLE,
      senderName: TICK_ENV.KORE_AGENT,
    });
    if (!written.ok) {
      throw new HarnessCliError(written.message);
    }
  }
}
