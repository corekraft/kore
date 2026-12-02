import type { Ledger, LedgerEvent } from "../ledger/index.js";
import type { Sender } from "../sender/index.js";
import { HarnessCliError } from "./harness-cli.js";
import type { OpenQuestion, PersonStep, NotifyPorts } from "./tick-notify.js";

const time = (event: LedgerEvent): number => Date.parse(event.occurredAt);

function answered(
  question: LedgerEvent,
  replies: readonly LedgerEvent[],
): boolean {
  return (
    question.number !== undefined &&
    replies.some(
      (reply) =>
        reply.number === question.number && time(reply) >= time(question),
    )
  );
}

function noticed(
  question: LedgerEvent,
  sends: readonly LedgerEvent[],
): boolean {
  return sends.some(
    (send) => send.label === "reserved" && time(send) > time(question),
  );
}

export class NotifyLedger implements Pick<
  NotifyPorts,
  "sent" | "openQuestions" | "record"
> {
  constructor(
    private readonly ledger: Pick<Ledger, "list" | "record">,
    private readonly now: () => string,
  ) {}

  async sent(idea: string, state: PersonStep): Promise<boolean> {
    const { events } = await this.ledger.list({
      kind: "session.send",
      idea,
    });
    return events.some((event) => event.label === state);
  }

  async openQuestions(idea: string): Promise<OpenQuestion[]> {
    const { events: routed } = await this.ledger.list({
      kind: "decision.routed",
      idea,
    });
    const questions = routed.filter((event) => event.route === "owner");
    if (questions.length === 0) {
      return [];
    }
    const { events: replies } = await this.ledger.list({
      kind: "owner.replied",
    });
    const { events: sends } = await this.ledger.list({
      kind: "session.send",
      idea,
    });
    return questions
      .filter((q) => !answered(q, replies) && !noticed(q, sends))
      .map((q) => ({ occurredAt: q.occurredAt }));
  }

  async record(event: {
    idea: string;
    state: PersonStep;
    pane: string;
    sender: Sender;
  }): Promise<void> {
    const written = await this.ledger.record({
      source: "claude",
      kind: "session.send",
      occurredAt: this.now(),
      pane: event.pane,
      idea: event.idea,
      label: event.state,
      ...(event.sender.session === undefined
        ? {}
        : {
            senderRole: event.sender.session.role,
            senderName: event.sender.session.name,
          }),
    });
    if (!written.ok) {
      throw new HarnessCliError(written.message);
    }
  }
}
