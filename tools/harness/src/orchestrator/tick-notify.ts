import { signedMessage, type Sender } from "../sender/index.js";
import { HarnessCliError } from "./harness-cli.js";
import type { IdeaStep, StepName } from "./tick.js";

export const NEEDS_A_PERSON = [
  "blocked",
  "needs-judgment",
  "needs-info",
  "reserved",
] as const;

export type PersonStep = (typeof NEEDS_A_PERSON)[number];

export function needsAPerson(
  step: StepName,
): step is Exclude<PersonStep, "reserved"> {
  return (NEEDS_A_PERSON as readonly string[]).includes(step);
}

const REASONS: Record<PersonStep, string> = {
  blocked:
    "a pane ended blocked, or a writer left no pull request; the owner decides",
  "needs-judgment":
    "a third send-back went to a judgment pane that already ran; the owner decides",
  "needs-info":
    "the judgment flow stopped it and labelled the idea needs-info; the owner decides",
  reserved:
    "a reserved question waits on the owner's reply on the idea's issue; the owner decides",
};

export interface OpenQuestion {
  occurredAt: string;
}

export interface NotifyPorts {
  attendedPane: (idea: string) => Promise<string | undefined>;
  sent: (idea: string, state: PersonStep) => Promise<boolean>;
  openQuestions: (idea: string) => Promise<readonly OpenQuestion[]>;
  send: (pane: string, body: string) => Promise<string | undefined>;
  record: (event: {
    idea: string;
    state: PersonStep;
    pane: string;
    sender: Sender;
  }) => Promise<void>;
}

export class TickNotifier {
  constructor(
    private readonly ports: NotifyPorts,
    private readonly env: Readonly<Record<string, string | undefined>>,
    private readonly command: string,
  ) {}

  async notify(step: IdeaStep): Promise<void> {
    await this.notifyReserved(step.idea);
    if (!needsAPerson(step.step)) {
      return;
    }
    const { idea } = step;
    const state = step.step;
    if (await this.ports.sent(idea, state)) {
      return;
    }
    await this.tell(idea, state);
  }

  private async notifyReserved(idea: string): Promise<void> {
    if ((await this.ports.openQuestions(idea)).length === 0) {
      return;
    }
    await this.tell(idea, "reserved");
  }

  private async tell(idea: string, state: PersonStep): Promise<void> {
    const pane = await this.ports.attendedPane(idea);
    if (pane === undefined) {
      return;
    }
    const signed = signedMessage(
      this.env,
      this.command,
      `Idea ${idea} needs a person: ${REASONS[state]}.`,
    );
    if ("error" in signed) {
      throw new HarnessCliError(signed.error);
    }
    const error = await this.ports.send(pane, signed.body);
    if (error !== undefined) {
      throw new HarnessCliError(
        `Could not tell the attended pane ${pane} that idea ${idea} needs a person: ${error}. Nothing was recorded, so the next pass tries again.`,
      );
    }
    await this.ports.record({
      idea,
      state,
      pane,
      sender: signed.sender,
    });
  }
}
