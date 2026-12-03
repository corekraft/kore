import type { BoundName } from "./tick-bounds.js";
import type { JudgmentStep } from "./tick-judgment.js";
import type { TickNotifier } from "./tick-notify.js";
import type { Starts } from "./tick-starts.js";
import type { Queue } from "./tick-ticket.js";

export type PaneState = "running" | "done" | "blocked" | "closed";

export interface IdeaPane {
  name: string;
  state: PaneState;
}

export type StepName =
  | "spawn-writer"
  | "relaunch-writer"
  | "spawn-judge"
  | "spawn-piece"
  | "spawn-live-proof"
  | "review"
  | "send-back"
  | "close"
  | "record-outcome"
  | "waiting"
  | "blocked"
  | "awaiting-judge"
  | "awaiting-outcome"
  | "merged"
  | "needs-judgment"
  | "not-queued"
  | "held"
  | JudgmentStep;

export interface IdeaStep {
  idea: string;
  issue?: number;
  step: StepName;
  pr?: number;
  pane?: string;
  bound?: BoundName;
  notice?: string;
}

export interface LiveProofPass {
  pass(queue: Queue, starts: Starts): Promise<IdeaStep[]>;
}

export type StepNotifier = Pick<TickNotifier, "notify">;
