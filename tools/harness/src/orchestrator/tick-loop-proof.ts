import type { FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./local-flag.js";
import type { Launch } from "./idea-run.js";
import type { Landing } from "./tick-loop-landing.js";
import type { LoopProofMark } from "./tick-loop-ledger.js";
import { parseProofReport } from "./tick-loop-report.js";
import type { Starts } from "./tick-starts.js";
import type { IdeaPane, IdeaStep, LiveProofPass } from "./tick-step.js";

export const LOOP_PROOFS_FLAG = "loop-live-proofs";

const TRACKING_ISSUE = 3277;
const MODEL = "claude-sonnet-5-5";
const PANE = /^loop-proof-(.+)-(\d{8})$/;

export function loopProofsOn(fs: FileSystem, root: string): Promise<boolean> {
  return localFlagOn(fs, root, LOOP_PROOFS_FLAG);
}

export function loopProofBrief(flag: string, provenance = false): string {
  return [
    `Prove the flag ${flag} live on this host, unattended. This is the scheduled live proof of ADR 0215 for the local environment. You only run the proof and report it: record no outcome, turn no flag on, commit nothing and open no pull request. The tick does those from your report.`,
    `Find the idea whose record names flag ${flag} and environment local (search docs/ideas, or run \`harness idea list\`). Its text says how the flag is proven.`,
    `Rehearse first: \`harness proof rehearse ${flag} --test <the flag's test>\`. Run nothing live unless the rehearsal passes at your head.`,
    "Then start from a fresh profile: `kore local down --environment local --prune`, then `kore local up`, which takes the host lease. Never pass `--purge-data`; if the prune refuses because data is retained, that refusal is the cause of a failed run.",
    "Run the flag's proof. Never dispatch live.yml or the nightly, and never reach kore-vps.",
    "End with `session report` and a summary file that holds one field per line:",
    "result: confirmed, refuted or failed (failed means the proof could not run)",
    "idea: <the idea's number>",
    "commit: <the full 40-character SHA of the head you proved>",
    "evidence: <the run's log or ledger reference>",
    "summary: <what was observed>",
    ...(provenance ? ["path: <the flagged path the run exercised>"] : []),
    "For a failed run, add the cause in plain words: the failing step and what it reported or was waiting for, never only that something timed out.",
  ].join("\n");
}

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
  marked(mark: LoopProofMark, flag: string, day: string): Promise<boolean>;
  mark(mark: LoopProofMark, flag: string, day: string): Promise<void>;
  reportOf(name: string): Promise<{ summary: string } | undefined>;
  land(landing: Landing): Promise<void>;
  fileFailure(flag: string, cause: string, run: string): Promise<void>;
}

const STEP = { idea: `ticket-${TRACKING_ISSUE}`, issue: TRACKING_ISSUE };

function leastRecent(
  flags: readonly string[],
  runs: ReadonlyMap<string, string>,
): string | undefined {
  return [...flags].sort((a, b) =>
    (runs.get(a) ?? "").localeCompare(runs.get(b) ?? ""),
  )[0];
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export class LoopProofs implements LiveProofPass {
  constructor(private readonly ports: LoopProofPorts) {}

  async pass(
    _queue: Parameters<LiveProofPass["pass"]>[0],
    starts: Starts,
  ): Promise<IdeaStep[]> {
    const { production, flags } = await this.ports.waiting();
    if (production) {
      return [];
    }
    const panes = await this.ports.panes();
    const finished = panes.find(
      (p) => p.state !== "closed" && p.state !== "running",
    );
    if (finished !== undefined) {
      await this.settle(finished.name);
      await this.ports.close(finished.name);
      return [{ ...STEP, step: "close", pane: finished.name }];
    }
    return this.start(flags, panes, starts);
  }

  private async start(
    flags: readonly string[],
    panes: readonly IdeaPane[],
    starts: Starts,
  ): Promise<IdeaStep[]> {
    const runs = await this.ports.runs();
    const today = this.ports.today();
    const flag = leastRecent(flags, runs);
    if (flag === undefined) {
      return [];
    }
    if (await this.occupied(panes)) {
      await starts.record(TRACKING_ISSUE, "live-proof");
      return [{ ...STEP, step: "held", bound: "live-proof" }];
    }
    if ([...runs.values()].includes(today)) {
      return [];
    }
    const bound = await starts.held(TRACKING_ISSUE);
    if (bound !== undefined) {
      return [{ ...STEP, step: "held", bound }];
    }
    const name = `loop-proof-${flag}-${today}`;
    await this.ports.mark("started", flag, today);
    await this.ports.spawn({
      role: "writer",
      name,
      issue: TRACKING_ISSUE,
      worktree: true,
      model: MODEL,
      brief: loopProofBrief(flag, await this.ports.provenance()),
    });
    starts.taken();
    return [{ ...STEP, step: "spawn-live-proof", pane: name }];
  }

  private async occupied(panes: readonly IdeaPane[]): Promise<boolean> {
    const all = [...panes, ...(await this.ports.ticketPanes())];
    return all.some((p) => p.state === "running");
  }

  private async settle(name: string): Promise<void> {
    const [, flag, day] = PANE.exec(name) ?? [];
    if (
      flag === undefined ||
      day === undefined ||
      (await this.ports.marked("landed", flag, day))
    ) {
      return;
    }
    const proof = parseProofReport((await this.ports.reportOf(name))?.summary);
    const run = `proof pane ${name}`;
    if (proof.result === "failed") {
      await this.ports.fileFailure(flag, proof.cause, run);
      return;
    }
    const evidence = `${run}: ${proof.evidence}`;
    await this.ports.mark("landed", flag, day);
    try {
      await this.ports.land({
        flag,
        day,
        proof,
        activate: proof.result === "confirmed",
      });
    } catch (error) {
      await this.ports.fileFailure(flag, messageOf(error), evidence);
      return;
    }
    if (proof.result === "refuted") {
      await this.ports.fileFailure(flag, proof.summary, evidence);
    }
  }
}
