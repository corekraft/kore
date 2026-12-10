import type { SendBackCategory } from "../ledger/index.js";
import type { OUTCOME_SOURCES } from "../outcome/index.js";
import type { QueueItem } from "../queue/index.js";
import { judgeReadRule } from "./judge-read-rule.js";

export const MAX_ROUNDS = 6;

export const LIGHT_JUDGE_MODEL = "claude-sonnet-5-5";

export interface Launch {
  role: "writer" | "judge" | "judgment" | "reader";
  name: string;
  brief: string;
  issue: number;
  worktree?: true;
  model?: string;
}

export interface Delivery {
  pr?: number;
  merged: boolean;
}

export interface Measured {
  kind: "experiment" | "usage" | "verification";
  source: (typeof OUTCOME_SOURCES)[number];
  result: "confirmed" | "refuted" | "inconclusive";
  evidence: string;
  summary: string;
}

export type PrecheckVerdict =
  | { sendBack: false }
  | { sendBack: true; reason: string; category: SendBackCategory };

export interface SendBackTier {
  count: number;
  model: string;
  escalate: boolean;
}

export interface Harness {
  queue(): Promise<QueueItem[]>;
  spawn(launch: Launch): Promise<void>;
  wait(name: string): Promise<"done" | "blocked">;
  close(name: string): Promise<void>;
  delivery(issue: number): Promise<Delivery>;
  lightPath(pr: number): Promise<boolean>;
  review(pr: number): Promise<void>;
  precheck(pr: number): Promise<PrecheckVerdict>;
  sendBack(
    pr: number,
    reason: string,
    category: SendBackCategory,
  ): Promise<void>;
  sendBacks(pr: number): Promise<SendBackTier>;
  escalate(pr: number): Promise<void>;
  recordOutcome(idea: string, outcome: Measured): Promise<void>;
}

export type RunStatus =
  | "outcome-recorded"
  | "awaiting-outcome"
  | "not-queued"
  | "blocked"
  | "gave-up";

export interface RunResult {
  status: RunStatus;
  rounds: number;
}

export interface Escalation {
  escalated: boolean;
  model: string | undefined;
}

type QueuedIdea = Extract<QueueItem, { kind: "idea" }>;

export async function runPane(
  harness: Harness,
  launch: Launch,
): Promise<"done" | "blocked"> {
  await harness.spawn(launch);
  const outcome = await harness.wait(launch.name);
  await harness.close(launch.name);
  return outcome;
}

export function writerLaunch(
  idea: string,
  issue: number,
  model: string | undefined,
  name: string = `idea-${idea}-writer`,
  brief: string = `Deliver idea ${idea} (issue #${issue}) as one pull request that says \`Refs #${issue}\`. Do not merge.`,
): Launch {
  return {
    role: "writer",
    name,
    issue,
    worktree: true,
    ...(model === undefined ? {} : { model }),
    brief,
  };
}

export function judgeLaunch(
  idea: string,
  pr: number,
  issue: number,
  name: string = `idea-${idea}-judge`,
  brief: string = `Judge PR #${pr} for idea ${idea} (issue #${issue}): run the precheck, then approve and merge it, or send it back with the reason. ${judgeReadRule(pr)}`,
): Launch {
  return {
    role: "judge",
    name,
    issue,
    brief,
  };
}

export async function writerStage(
  harness: Harness,
  idea: string,
  issue: number,
  model: string | undefined,
): Promise<number | undefined> {
  const outcome = await runPane(harness, writerLaunch(idea, issue, model));
  return outcome === "done" ? (await harness.delivery(issue)).pr : undefined;
}

export function lightStage(
  harness: Pick<Harness, "lightPath">,
  pr: number,
): Promise<boolean> {
  return harness.lightPath(pr);
}

export async function reviewStage(
  harness: Pick<Harness, "review">,
  pr: number,
): Promise<void> {
  await harness.review(pr);
}

export function precheckStage(
  harness: Pick<Harness, "precheck">,
  pr: number,
): Promise<PrecheckVerdict> {
  return harness.precheck(pr);
}

export async function sendBackStage(
  harness: Pick<Harness, "sendBack">,
  pr: number,
  reason: string,
  category: SendBackCategory,
): Promise<void> {
  await harness.sendBack(pr, reason, category);
}

export async function judgeStage(
  harness: Harness,
  idea: string,
  pr: number,
  issue: number,
  light = false,
): Promise<boolean> {
  const launch = judgeLaunch(idea, pr, issue);
  await runPane(
    harness,
    light ? { ...launch, model: LIGHT_JUDGE_MODEL } : launch,
  );
  return (await harness.delivery(issue)).merged;
}

export async function escalateStage(
  harness: Pick<Harness, "sendBacks" | "escalate">,
  pr: number,
  state: Escalation,
): Promise<Escalation> {
  const tier = await harness.sendBacks(pr);
  if (!tier.escalate) {
    return state;
  }
  if (!state.escalated) {
    await harness.escalate(pr);
  }
  return { escalated: true, model: tier.model };
}

export async function queueStage(
  harness: Harness,
  idea: string,
): Promise<QueuedIdea | undefined> {
  return (await harness.queue()).find(
    (item): item is QueuedIdea => item.kind === "idea" && item.idea === idea,
  );
}

export async function outcomeStage(
  harness: Pick<Harness, "recordOutcome">,
  idea: string,
  outcome: Measured,
): Promise<void> {
  await harness.recordOutcome(idea, outcome);
}

export class IdeaRun {
  constructor(
    private readonly harness: Harness,
    private readonly betweenWork?: () => Promise<void>,
    private readonly lightPathOn: boolean = false,
  ) {}

  async run(idea: string, outcome: Measured | undefined): Promise<RunResult> {
    const result = await this.drive(idea, outcome);
    if (result.status !== "not-queued") {
      await this.betweenWork?.();
    }
    return result;
  }

  private async drive(
    idea: string,
    outcome: Measured | undefined,
  ): Promise<RunResult> {
    const queued = await queueStage(this.harness, idea);
    if (queued === undefined) {
      return { status: "not-queued", rounds: 0 };
    }
    let escalation: Escalation = { escalated: false, model: undefined };
    for (let round = 1; round <= MAX_ROUNDS; round++) {
      const pr = await writerStage(
        this.harness,
        idea,
        queued.issue,
        escalation.model,
      );
      if (pr === undefined) {
        return { status: "blocked", rounds: round };
      }
      if (!(await this.judge(idea, pr, queued.issue))) {
        escalation = await escalateStage(this.harness, pr, escalation);
        await queueStage(this.harness, idea);
        continue;
      }
      if (outcome === undefined) {
        return { status: "awaiting-outcome", rounds: round };
      }
      await outcomeStage(this.harness, idea, outcome);
      return { status: "outcome-recorded", rounds: round };
    }
    return { status: "gave-up", rounds: MAX_ROUNDS };
  }

  private async judge(
    idea: string,
    pr: number,
    issue: number,
  ): Promise<boolean> {
    const light = this.lightPathOn && (await lightStage(this.harness, pr));
    if (!light) {
      await reviewStage(this.harness, pr);
    }
    const verdict = await precheckStage(this.harness, pr);
    if (verdict.sendBack) {
      await sendBackStage(this.harness, pr, verdict.reason, verdict.category);
      return false;
    }
    return judgeStage(this.harness, idea, pr, issue, light);
  }
}
