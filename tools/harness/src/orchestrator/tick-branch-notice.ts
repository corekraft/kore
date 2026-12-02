import { HarnessCliError } from "./harness-cli.js";
import type { TickNotifier } from "./tick-notify.js";
import type { IdeaPane, IdeaStep } from "./tick.js";

const HEAD_LENGTH = 7;

export type BranchTrigger = "conflict" | "behind-and-ready";

const REASON: Record<BranchTrigger, string> = {
  conflict: "conflicts with main",
  "behind-and-ready": "is ready to merge but is behind main",
};

export function branchNoticeBody(trigger: BranchTrigger, pr: number): string {
  const pinned =
    'run `node skills/bin/harness.mjs session report --outcome done --summary "pinned: no change"` and stop';
  return `Branch update notice: PR #${pr} ${REASON[trigger]}. Merge origin/main into your branch and push it; never rebase or force-push. If your brief pins a live proof to your head, ${pinned}.`;
}

export function branchNoticeKey(
  pr: number,
  head: string,
  main: string,
): string {
  return `branch-notice:${pr}:${head.slice(0, HEAD_LENGTH)}:${main.slice(0, HEAD_LENGTH)}`;
}

export interface BranchPorts {
  delivery: (issue: number) => Promise<{ pr?: number; merged: boolean }>;
  panes: (idea: string) => Promise<IdeaPane[]>;
  mergeState: (pr: number) => Promise<string>;
  ciGreen: (pr: number) => Promise<boolean>;
  precheckFailing: (pr: number) => Promise<boolean>;
  head: (pr: number) => Promise<string>;
  mainHead: () => Promise<string>;
  sent: (idea: string, key: string) => Promise<boolean>;
  send: (writer: string, body: string) => Promise<string | undefined>;
  record: (event: {
    idea: string;
    key: string;
    writer: string;
  }) => Promise<void>;
}

type Read<T> = { ok: true; value: T } | { ok: false; error: string };

async function readOr<T>(read: () => Promise<T>): Promise<Read<T>> {
  try {
    return { ok: true, value: await read() };
  } catch (error) {
    if (!(error instanceof HarnessCliError)) {
      throw error;
    }
    return { ok: false, error: error.message };
  }
}

type Decision = { trigger: BranchTrigger } | { report: string };

export class BranchNotice {
  constructor(private readonly ports: BranchPorts) {}

  async check(idea: string, issue: number): Promise<string | undefined> {
    const delivery = await this.ports.delivery(issue);
    if (delivery.pr === undefined || delivery.merged) {
      return undefined;
    }
    const pr = delivery.pr;
    const state = await readOr(() => this.ports.mergeState(pr));
    if (!state.ok) {
      return `PR #${pr}: its merge state is unreadable (${state.error}); no notice was sent.`;
    }
    const decision = await this.decide(pr, state.value);
    if (decision === undefined) {
      return undefined;
    }
    return "report" in decision
      ? decision.report
      : this.notify(idea, pr, decision.trigger);
  }

  private async decide(
    pr: number,
    state: string,
  ): Promise<Decision | undefined> {
    if (state === "DIRTY") {
      return { trigger: "conflict" };
    }
    if (state !== "BEHIND") {
      return undefined;
    }
    const ci = await readOr(() => this.ports.ciGreen(pr));
    if (!ci.ok) {
      return {
        report: `PR #${pr}: its CI is unreadable (${ci.error}); no notice was sent.`,
      };
    }
    if (!ci.value) {
      return undefined;
    }
    const failing = await readOr(() => this.ports.precheckFailing(pr));
    if (!failing.ok) {
      return {
        report: `PR #${pr}: the judge precheck is unreadable (${failing.error}); no notice was sent.`,
      };
    }
    return failing.value ? undefined : { trigger: "behind-and-ready" };
  }

  private async notify(
    idea: string,
    pr: number,
    trigger: BranchTrigger,
  ): Promise<string | undefined> {
    const head = await this.ports.head(pr);
    const main = await readOr(() => this.ports.mainHead());
    if (!main.ok) {
      return `PR #${pr}: origin/main's head is unreadable (${main.error}); no notice was sent.`;
    }
    const key = branchNoticeKey(pr, head, main.value);
    if (await this.ports.sent(idea, key)) {
      return undefined;
    }
    const writer = (await this.ports.panes(idea)).find(
      (p) => p.state === "running" && p.name.includes("-writer"),
    );
    if (writer === undefined) {
      return `PR #${pr} ${REASON[trigger]}, but no writer pane is live, so no notice was sent; the owner or the main session tells the writer.`;
    }
    const error = await this.ports.send(
      writer.name,
      branchNoticeBody(trigger, pr),
    );
    if (error !== undefined) {
      return `PR #${pr}: the notice to ${writer.name} was not sent: ${error}`;
    }
    await this.ports.record({ idea, key, writer: writer.name });
    return `Branch update notice sent to ${writer.name} for PR #${pr} (${trigger}).`;
  }
}

export class BranchStepNotifier implements Pick<TickNotifier, "notify"> {
  constructor(
    private readonly notifier: Pick<TickNotifier, "notify">,
    private readonly branches: Pick<BranchNotice, "check">,
  ) {}

  async notify(step: IdeaStep): Promise<void> {
    await this.notifier.notify(step);
    if (step.issue === undefined) {
      return;
    }
    const notice = await this.branches.check(step.idea, step.issue);
    if (notice !== undefined) {
      step.notice = notice;
    }
  }
}
