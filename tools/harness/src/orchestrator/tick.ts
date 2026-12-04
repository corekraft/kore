import {
  escalateStage,
  outcomeStage,
  precheckStage,
  reviewStage,
  sendBackStage,
  type Harness,
  type Measured,
} from "./idea-run.js";
import { OPEN_GATE, type PassGate } from "./tick-bounds.js";
import { TickJudgment, type JudgmentPorts } from "./tick-judgment.js";
import type {
  IdeaPane,
  IdeaStep,
  LiveProofPass,
  StepName,
  StepNotifier,
} from "./tick-step.js";
import type { StoredPlan } from "./tick-plan-store.js";
import { nextPiece, pieceLaunch } from "./tick-piece.js";
import { Starts } from "./tick-starts.js";
import {
  isTicketKey,
  type Queue,
  type QueuedIdea,
  judgeFor,
  workedItems,
  writerFor,
} from "./tick-ticket.js";

const JUDGMENT_AFTER = 3;
const HEAD_LENGTH = 7;

type Done = (
  step: StepName,
  extra?: Partial<Pick<IdeaStep, "pr" | "pane" | "bound">>,
) => IdeaStep;

export type TickPorts = Pick<
  Harness,
  | "queue"
  | "spawn"
  | "close"
  | "delivery"
  | "review"
  | "precheck"
  | "sendBack"
  | "sendBacks"
  | "escalate"
  | "recordOutcome"
> & {
  panes(idea: string): Promise<IdeaPane[]>;
  head(pr: number): Promise<string>;
  reviewPosted(pr: number, head: string): Promise<boolean>;
  reportOf: JudgmentPorts["reportOf"];
  needsInfo(issue: number, reason: string): Promise<void>;
  workPlan(idea: string): Promise<StoredPlan | undefined>;
  persistPlan: JudgmentPorts["persistPlan"];
  ticketsOn(): Promise<boolean>;
  issueTitle(issue: number): Promise<string>;
};

interface Change {
  pr: number;
  head: string;
}

export class Tick {
  private readonly live: LiveProofPass[] = [];

  constructor(
    private readonly ports: TickPorts,
    private readonly outcomes: ReadonlyMap<string, Measured> = new Map(),
    private readonly gate: PassGate = OPEN_GATE,
    private readonly judgment: TickJudgment = new TickJudgment(ports),
    private readonly notifier: StepNotifier = {
      notify: async () => undefined,
    },
  ) {}

  withLiveProofs(live: LiveProofPass): this {
    this.live.push(live);
    return this;
  }

  async pass(only?: string): Promise<IdeaStep[]> {
    const queue = await this.ports.queue();
    const ideas = await workedItems(queue, this.ports, only);
    const starts = new Starts(await this.gate.read(), this.gate);
    const steps: IdeaStep[] = [];
    for (const item of ideas) {
      const step = await this.advance(item, queue, starts);
      await this.notifier.notify(step);
      steps.push(step);
    }
    for (const live of only === undefined ? this.live : []) {
      for (const step of await live.pass(queue, starts)) {
        await this.notifier.notify(step);
        steps.push(step);
      }
    }
    if (only !== undefined && ideas.length === 0) {
      steps.push({ idea: only, step: "not-queued" });
    }
    return steps;
  }

  private async advance(
    item: QueuedIdea,
    queue: Queue,
    starts: Starts,
  ): Promise<IdeaStep> {
    const { idea, issue } = item;
    const done: Done = (step, extra = {}) => ({ idea, issue, step, ...extra });
    const panes = await this.ports.panes(idea);
    if (panes.some((p) => p.state === "running")) {
      return done("waiting");
    }
    const planned = isTicketKey(idea)
      ? undefined
      : await this.planned(item, panes, done, starts);
    if (planned !== undefined) {
      return planned;
    }
    const finished = panes.find((p) => p.state !== "closed");
    if (finished !== undefined) {
      await this.ports.close(finished.name);
      return done("close", { pane: finished.name });
    }
    const delivery = await this.ports.delivery(issue);
    if (delivery.pr === undefined) {
      return this.firstWriter(item, panes, done, starts);
    }
    const pr = delivery.pr;
    if (delivery.merged) {
      return this.merged(item, pr, done);
    }
    const head = (await this.ports.head(pr)).slice(0, HEAD_LENGTH);
    const sentBack = queue.some((q) => q.kind === "send-back" && q.pr === pr);
    return sentBack
      ? this.relaunch(item, { pr, head }, panes, done, starts)
      : this.review(item, { pr, head }, panes, done, starts);
  }

  private async planned(
    item: QueuedIdea,
    panes: readonly IdeaPane[],
    done: Done,
    starts: Starts,
  ): Promise<IdeaStep | undefined> {
    const { idea, issue } = item;
    const judged = await this.judgment.consume(idea, issue, panes, () =>
      starts.admit(issue),
    );
    if (judged !== undefined) {
      const { step, ...extra } = judged;
      return done(step, extra);
    }
    return this.pieceStep(item, panes, done, starts);
  }

  private async pieceStep(
    { idea, issue }: QueuedIdea,
    panes: readonly IdeaPane[],
    done: Done,
    starts: Starts,
  ): Promise<IdeaStep | undefined> {
    const plan = await this.ports.workPlan(idea);
    const next = nextPiece(idea, plan?.work ?? [], panes);
    if (next.step === "pass") {
      return undefined;
    }
    if (next.step === "blocked") {
      return done("blocked", { pane: next.name });
    }
    const bound = await starts.admit(issue);
    if (bound !== undefined) {
      return done("held", { bound });
    }
    await this.ports.spawn(pieceLaunch(idea, issue, next.piece, next.name));
    return done("spawn-piece", { pane: next.name });
  }

  private async firstWriter(
    { idea, issue }: QueuedIdea,
    panes: readonly IdeaPane[],
    done: Done,
    starts: Starts,
  ): Promise<IdeaStep> {
    if (panes.some((p) => p.name === `idea-${idea}-writer`)) {
      return done("blocked");
    }
    const bound = await starts.held(issue);
    if (bound !== undefined) {
      return done("held", { bound });
    }
    await this.ports.spawn(
      await writerFor({ idea, issue }, this.ports, undefined),
    );
    starts.taken();
    return done("spawn-writer");
  }

  private async merged(
    { idea }: QueuedIdea,
    pr: number,
    done: (step: StepName, extra: { pr: number }) => IdeaStep,
  ): Promise<IdeaStep> {
    if (isTicketKey(idea)) {
      return done("merged", { pr });
    }
    const outcome = this.outcomes.get(idea);
    if (outcome === undefined) {
      return done("awaiting-outcome", { pr });
    }
    await outcomeStage(this.ports, idea, outcome);
    return done("record-outcome", { pr });
  }

  private async relaunch(
    { idea, issue }: QueuedIdea,
    { pr, head }: Change,
    panes: readonly IdeaPane[],
    done: Done,
    starts: Starts,
  ): Promise<IdeaStep> {
    const name = `idea-${idea}-writer-${head}`;
    if (panes.some((p) => p.name === name)) {
      return done("blocked", { pr });
    }
    const tier = await this.ports.sendBacks(pr);
    if (tier.count >= JUDGMENT_AFTER) {
      if (isTicketKey(idea) || this.judgment.begun(idea, panes)) {
        return done("needs-judgment", { pr });
      }
      const started = await this.judgment.begin(
        idea,
        issue,
        pr,
        tier.count,
        () => starts.admit(issue),
      );
      const { step, ...extra } = started;
      return done(step, { pr, ...extra });
    }
    const bound = await starts.held(issue);
    if (bound !== undefined) {
      return done("held", { pr, bound });
    }
    const escalation = await escalateStage(this.ports, pr, {
      escalated: false,
      model: undefined,
    });
    await this.ports.spawn(
      await writerFor({ idea, issue }, this.ports, escalation.model, name),
    );
    starts.taken();
    return done("relaunch-writer", { pr, pane: name });
  }

  private async review(
    { idea, issue }: QueuedIdea,
    { pr, head }: Change,
    panes: readonly IdeaPane[],
    done: Done,
    starts: Starts,
  ): Promise<IdeaStep> {
    const name = `idea-${idea}-judge-${head}`;
    if (panes.some((p) => p.name === name)) {
      return done("awaiting-judge", { pr });
    }
    if (!(await this.ports.reviewPosted(pr, head))) {
      const bound = await starts.held(issue);
      if (bound !== undefined) {
        return done("held", { pr, bound });
      }
      await reviewStage(this.ports, pr);
      starts.taken();
      return done("review", { pr });
    }
    const verdict = await precheckStage(this.ports, pr);
    if (verdict.sendBack) {
      await sendBackStage(this.ports, pr, verdict.reason, verdict.category);
      return done("send-back", { pr });
    }
    const bound = await starts.held(issue);
    if (bound !== undefined) {
      return done("held", { pr, bound });
    }
    await this.ports.spawn(
      await judgeFor({ idea, issue }, this.ports, pr, name),
    );
    starts.taken();
    return done("spawn-judge", { pr, pane: name });
  }
}

export type {
  IdeaPane,
  IdeaStep,
  LiveProofPass,
  PaneState,
  StepName,
} from "./tick-step.js";
