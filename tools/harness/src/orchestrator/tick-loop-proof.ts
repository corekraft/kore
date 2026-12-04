import type { FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./local-flag.js";
import { HarnessCliError } from "./harness-cli.js";
import { loopProofBrief } from "./tick-loop-brief.js";
import { parseProofReport } from "./tick-loop-report.js";
import type { Starts } from "./tick-starts.js";
import type {
  IdeaPane,
  IdeaStep,
  LiveProofPass,
  Landing,
  LoopProofPorts,
} from "./tick-step.js";

export type { LoopProofPorts } from "./tick-step.js";

export const LOOP_PROOFS_FLAG = "loop-live-proofs";

const TRACKING_ISSUE = 3277;
const MODEL = "claude-sonnet-5-5";
const PANE = /^loop-proof-(.+)-(\d{8})$/;

export function loopProofsOn(fs: FileSystem, root: string): Promise<boolean> {
  return localFlagOn(fs, root, LOOP_PROOFS_FLAG);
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
      const notice = await this.settle(finished.name);
      await this.ports.close(finished.name);
      return [
        {
          ...STEP,
          step: "close",
          pane: finished.name,
          ...(notice === undefined ? {} : { notice }),
        },
      ];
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
    const pending = await this.ports.pending();
    const flag = leastRecent(
      flags.filter((f) => !pending.includes(f)),
      runs,
    );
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

  private async settle(name: string): Promise<string | undefined> {
    const [, flag, day] = PANE.exec(name) ?? [];
    if (
      flag === undefined ||
      day === undefined ||
      (await this.ports.marked("landed", flag, day))
    ) {
      return undefined;
    }
    const proof = parseProofReport((await this.ports.reportOf(name))?.summary);
    const run = `proof pane ${name}`;
    if (proof.result === "failed") {
      await this.ports.fileFailure(flag, proof.cause, run);
      return undefined;
    }
    const evidence = `${run}: ${proof.evidence}`;
    let notice: string | undefined;
    if (!(await this.ports.marked("recorded", flag, day))) {
      const landed = await this.landOnce({ flag, day, proof }, evidence);
      if (landed === undefined) {
        return undefined;
      }
      notice = landed.notice;
    }
    if (proof.result === "refuted") {
      await this.ports.fileFailure(flag, proof.summary, evidence);
    }
    await this.ports.mark("landed", flag, day);
    return notice;
  }

  private async landOnce(
    { flag, day, proof }: Omit<Landing, "activate">,
    evidence: string,
  ): Promise<{ notice: string | undefined } | undefined> {
    if (await this.ports.marked("landing", flag, day)) {
      await this.ports.fileFailure(
        flag,
        `the landing was interrupted; finish or discard it in .claude/worktrees/loop-proof-land-${flag}-${day}`,
        evidence,
      );
      return undefined;
    }
    await this.ports.mark("landing", flag, day);
    let notice: string | undefined;
    try {
      notice = await this.ports.land({
        flag,
        day,
        proof,
        activate: proof.result === "confirmed",
      });
    } catch (error) {
      if (!(error instanceof HarnessCliError)) {
        throw error;
      }
      await this.ports.fileFailure(flag, error.message, evidence);
      return undefined;
    }
    await this.ports.mark("recorded", flag, day);
    return { notice };
  }
}
