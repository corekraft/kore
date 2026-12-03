import type { PlanCheck, WorkPiece } from "./judgment-check.js";
import type { Delivery, Launch } from "./idea-run.js";
import { decide, type Next } from "./judgment-flow.js";
import {
  judgmentBrief,
  readerBrief,
  type ReaderSummary,
} from "./judgment-briefs.js";
import {
  flowOf,
  isFinished,
  isOpen,
  judgmentName,
  readerName,
  retryName,
  type Decision,
  type Flow,
  type FlowPane,
  type ReadRound,
} from "./judgment-panes.js";
import { checkNames, checkPlan, type ReadRequest } from "./judgment-plan.js";
import {
  readPlanOf,
  readSummaryOf,
  type AnswerReads,
} from "./judgment-read.js";
import type { BoundName } from "./tick-bounds.js";

export type JudgmentStep =
  | "spawn-judgment"
  | "retry-judgment"
  | "spawn-readers"
  | "plan-recorded"
  | "needs-info"
  | "held";

export interface JudgmentOutcome {
  step: JudgmentStep;
  pane?: string;
  bound?: BoundName;
}

export type Admit = () => Promise<BoundName | undefined>;

export interface JudgmentPorts {
  spawn: (launch: Launch) => Promise<void>;
  close: (name: string) => Promise<void>;
  reportOf: AnswerReads["reportOf"];
  delivery: (issue: number) => Promise<Delivery>;
  needsInfo: (issue: number, reason: string) => Promise<void>;
  persistPlan: (
    idea: string,
    issue: number,
    work: readonly WorkPiece[],
  ) => Promise<void>;
}

interface Ctx {
  idea: string;
  issue: number;
  admit: Admit;
}

export class TickJudgment {
  constructor(private readonly ports: JudgmentPorts) {}

  begun(idea: string, panes: readonly FlowPane[]): boolean {
    return flowOf(idea, panes).decisions.length > 0;
  }

  async begin(
    idea: string,
    issue: number,
    pr: number | undefined,
    sendBacks: number,
    admit: Admit,
  ): Promise<JudgmentOutcome> {
    const bound = await admit();
    if (bound !== undefined) {
      return { step: "held", bound };
    }
    const name = judgmentName(idea, 1);
    await this.ports.spawn({
      role: "judgment",
      name,
      issue,
      brief: judgmentBrief(idea, issue, pr, { kind: "start", sendBacks }),
    });
    return { step: "spawn-judgment", pane: name };
  }

  async consume(
    idea: string,
    issue: number,
    panes: readonly FlowPane[],
    admit: Admit,
  ): Promise<JudgmentOutcome | undefined> {
    const flow = flowOf(idea, panes);
    const latest = flow.decisions.at(-1);
    if (latest === undefined) {
      return undefined;
    }
    const ctx: Ctx = { idea, issue, admit };
    if (isOpen(latest.pane)) {
      return isFinished(latest.pane) ? this.act(ctx, flow, latest) : undefined;
    }
    const round = flow.rounds.find((r) => r.ord === latest.ord);
    if (round === undefined || !round.readers.some(isOpen)) {
      return undefined;
    }
    return this.collect(ctx, flow, round);
  }

  private async act(
    ctx: Ctx,
    flow: Flow,
    latest: Decision,
  ): Promise<JudgmentOutcome | undefined> {
    const read = await readPlanOf(this.ports, latest.pane.name);
    const checked: PlanCheck = checkNames(
      ctx.idea,
      read.ok ? checkPlan(read.raw) : { ok: false, error: read.error },
    );
    const priorRounds = flow.rounds.filter((r) => r.ord < latest.ord).length;
    const next: Next = decide(
      { readRounds: priorRounds, refusals: flow.refusals },
      checked,
    );
    if (next.step === "read") {
      const have = flow.rounds.find((r) => r.ord === latest.ord)?.readers;
      return this.startReaders(
        ctx,
        latest,
        next.reads,
        new Set((have ?? []).map((r) => r.name)),
      );
    }
    if (next.step === "retry") {
      return this.retry(ctx, latest, next.reason);
    }
    if (next.step === "needs-info") {
      await this.ports.needsInfo(ctx.issue, next.reason);
      await this.ports.close(latest.pane.name);
      return { step: "needs-info" };
    }
    return this.work(ctx, latest, next.work);
  }

  private async work(
    ctx: Ctx,
    latest: Decision,
    work: readonly WorkPiece[],
  ): Promise<JudgmentOutcome> {
    await this.ports.persistPlan(ctx.idea, ctx.issue, work);
    await this.ports.close(latest.pane.name);
    return { step: "plan-recorded" };
  }

  private async startReaders(
    ctx: Ctx,
    latest: Decision,
    reads: readonly ReadRequest[],
    have: ReadonlySet<string>,
  ): Promise<JudgmentOutcome> {
    const bound = await ctx.admit();
    if (bound !== undefined) {
      return { step: "held", bound };
    }
    for (const [at, read] of reads.entries()) {
      const name = readerName(ctx.idea, latest.ord, at + 1);
      if (!have.has(name)) {
        await this.ports.spawn({
          role: "reader",
          name,
          issue: ctx.issue,
          brief: readerBrief(ctx.idea, ctx.issue, read),
        });
      }
    }
    await this.ports.close(latest.pane.name);
    return { step: "spawn-readers" };
  }

  private async retry(
    ctx: Ctx,
    latest: Decision,
    reason: string,
  ): Promise<JudgmentOutcome> {
    const bound = await ctx.admit();
    if (bound !== undefined) {
      return { step: "held", bound };
    }
    const { pr } = await this.ports.delivery(ctx.issue);
    const name = retryName(ctx.idea, latest.ord + 1);
    await this.ports.spawn({
      role: "judgment",
      name,
      issue: ctx.issue,
      brief: judgmentBrief(ctx.idea, ctx.issue, pr, { kind: "retry", reason }),
    });
    await this.ports.close(latest.pane.name);
    return { step: "retry-judgment", pane: name };
  }

  private async collect(
    ctx: Ctx,
    flow: Flow,
    round: ReadRound,
  ): Promise<JudgmentOutcome | undefined> {
    const open = round.readers.filter(isOpen);
    if (!open.every(isFinished)) {
      return undefined;
    }
    const bound = await ctx.admit();
    if (bound !== undefined) {
      return { step: "held", bound };
    }
    const summaries: ReaderSummary[] = [];
    for (const reader of open) {
      summaries.push({
        name: reader.name,
        text: await readSummaryOf(this.ports, reader.name),
      });
    }
    const { pr } = await this.ports.delivery(ctx.issue);
    const name = judgmentName(ctx.idea, flow.nextOrd);
    await this.ports.spawn({
      role: "judgment",
      name,
      issue: ctx.issue,
      brief: judgmentBrief(ctx.idea, ctx.issue, pr, {
        kind: "after-reads",
        summaries,
      }),
    });
    for (const reader of open) {
      await this.ports.close(reader.name);
    }
    return { step: "spawn-judgment", pane: name };
  }
}
