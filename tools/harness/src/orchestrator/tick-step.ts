import type { Launch } from "./idea-run.js";
import type { Landing } from "./tick-loop-landing.js";
import type { LoopProofMark } from "./tick-loop-ledger.js";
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

export type { Landing };

export interface LiveProofPass {
  pass(queue: Queue, starts: Starts): Promise<IdeaStep[]>;
}

export type StepNotifier = Pick<TickNotifier, "notify">;

export interface WaitingFlags {
  production: boolean;
  flags: readonly string[];
}

export interface LoopProofPorts {
  waiting(): Promise<WaitingFlags>;
  panes(): Promise<IdeaPane[]>;
  ticketPanes(): Promise<IdeaPane[]>;
  spawn(launch: Launch): Promise<void>;
  close(name: string): Promise<void>;
  provenance(): Promise<boolean>;
  today(): string;
  runs(): Promise<Map<string, string>>;
  pending(): Promise<readonly string[]>;
  marked(mark: LoopProofMark, flag: string, day: string): Promise<boolean>;
  mark(mark: LoopProofMark, flag: string, day: string): Promise<void>;
  reportOf(name: string): Promise<{ summary: string } | undefined>;
  land(landing: Landing): Promise<string | undefined>;
  fileFailure(flag: string, cause: string, run: string): Promise<void>;
}
