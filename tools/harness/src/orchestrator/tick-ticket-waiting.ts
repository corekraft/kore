import { formatSender, senderFrom } from "../sender/index.js";
import type { IdeaStep, StepNotifier } from "./tick-step.js";
import { isTicketKey } from "./tick-ticket.js";
import { TICK_COMMAND, TICK_ENV } from "./tick-cli.js";

export const waitingKey = (pr: number): string => `merged-pr:${pr}`;

export function waitingBody(line: string, pr: number, issue: number): string {
  return `${line}\nPR #${pr} merged, so issue #${issue} waits on a live proof or an owner step. Add the \`live-proof\` label for a live proof, add an assignee for an owner step, or close the issue.`;
}

export interface WaitingPorts {
  sent: (idea: string, key: string) => Promise<boolean>;
  comment: (issue: number, body: string) => Promise<string | undefined>;
  record: (event: { idea: string; key: string }) => Promise<void>;
}

export class WaitingTicketNotice {
  constructor(private readonly ports: WaitingPorts) {}

  async check(step: IdeaStep): Promise<string | undefined> {
    if (
      step.step !== "merged" ||
      step.issue === undefined ||
      step.pr === undefined ||
      !isTicketKey(step.idea)
    ) {
      return undefined;
    }
    const { idea, issue, pr } = {
      idea: step.idea,
      issue: step.issue,
      pr: step.pr,
    };
    const key = waitingKey(pr);
    if (await this.ports.sent(idea, key)) {
      return undefined;
    }
    const sender = senderFrom(TICK_ENV, TICK_COMMAND);
    if ("error" in sender) {
      return `PR #${pr} merged, but the waiting comment on issue #${issue} was not posted: ${sender.error}`;
    }
    const error = await this.ports.comment(
      issue,
      waitingBody(formatSender(sender), pr, issue),
    );
    if (error !== undefined) {
      return `Issue #${issue}: the waiting comment for merged PR #${pr} was not posted: ${error}`;
    }
    await this.ports.record({ idea, key });
    return `Waiting comment posted on issue #${issue} for merged PR #${pr}.`;
  }
}

export class WaitingStepNotifier implements StepNotifier {
  constructor(
    private readonly notifier: StepNotifier,
    private readonly waiting: Pick<WaitingTicketNotice, "check">,
  ) {}

  async notify(step: IdeaStep): Promise<void> {
    await this.notifier.notify(step);
    const notice = await this.waiting.check(step);
    if (notice !== undefined) {
      step.notice =
        step.notice === undefined ? notice : `${step.notice}\n${notice}`;
    }
  }
}
