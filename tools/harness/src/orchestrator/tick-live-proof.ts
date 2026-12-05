import { ticketQueueOn, type QueueItem } from "../queue/index.js";
import type { FileSystem } from "../runtime/index.js";
import type { Launch } from "./idea-run.js";
import { localFlagOn } from "./local-flag.js";
import type { BoundName } from "./tick-bounds.js";
import type { IdeaPane, IdeaStep } from "./tick.js";
import type { Starts } from "./tick-starts.js";

export const LIVE_PROOFS_FLAG = "tick-live-proofs";

export const LIVE_PROOF_LABEL = "live-proof";

const NAME_PREFIX = "live-proof-";
const MODEL = "claude-sonnet-5-5";

export async function liveProofsOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  return (
    (await ticketQueueOn(fs, root)) &&
    (await localFlagOn(fs, root, LIVE_PROOFS_FLAG))
  );
}

export function liveProofName(issue: number): string {
  return `${NAME_PREFIX}${issue}`;
}

export function liveProofBrief(issue: number, provenance = false): string {
  const path = provenance
    ? ", and the flagged path the run exercised (`path: <flagged path>`)"
    : "";
  return [
    `Run the live proof that issue #${issue} names, on the delivery host. Read the issue first.`,
    "Take the host lease the way a live run does (`kore local up` takes it), run `kore local up` on the configured local context, then the test task the issue names.",
    "A ticket has no idea of its own. For each flag the ticket proves, find the idea whose record names that flag and environment (search docs/ideas, or run `harness idea list`).",
    "Record no outcome and turn no flag on: a writer pane is refused both. The outcome is not recorded automatically yet, so your comment on the issue is the result, and you only prove and report.",
    "If no idea names the flag, comment the gap on the ticket with `harness decision ask`, which labels it needs-info, and end blocked.",
    `Also comment each flag's result on the issue through a harness command, which writes the sender line: its idea, its result (confirmed or refuted), the commit you proved, the evidence (the run's log or ledger reference) and one line of summary${path}.`,
    "Never run `harness flag activate`.",
    "On a missing prerequisite, run `harness decision ask` to comment the blocker and its clearing command (it labels the issue needs-info), then end blocked.",
    "Never dispatch live.yml or the nightly, and never reach kore-vps.",
  ].join("\n");
}

export interface LiveProofPorts {
  panes(): Promise<IdeaPane[]>;
  spawn(launch: Launch): Promise<void>;
  close(name: string): Promise<void>;
  provenance(): Promise<boolean>;
  loopPanes(): Promise<IdeaPane[]>;
}

const issueOf = (name: string): number =>
  Number(name.slice(NAME_PREFIX.length));

const stepFor = (issue: number): Pick<IdeaStep, "idea" | "issue"> => ({
  idea: `ticket-${issue}`,
  issue,
});

export class LiveProofs {
  constructor(private readonly ports: LiveProofPorts) {}

  async pass(queue: readonly QueueItem[], starts: Starts): Promise<IdeaStep[]> {
    const tickets = queue.flatMap((item) =>
      item.kind === "ticket" && item.labels.includes(LIVE_PROOF_LABEL)
        ? [item.issue]
        : [],
    );
    if (tickets.length === 0) {
      return [];
    }
    const panes = await this.ports.panes();
    const finished = panes.find(
      (p) => p.state !== "closed" && p.state !== "running",
    );
    if (finished !== undefined) {
      await this.ports.close(finished.name);
      return [
        {
          ...stepFor(issueOf(finished.name)),
          step: "close",
          pane: finished.name,
        },
      ];
    }
    const issue = tickets.find(
      (n) => !panes.some((p) => p.name === liveProofName(n)),
    );
    if (issue === undefined) {
      return [{ ...stepFor(tickets[0] as number), step: "blocked" }];
    }
    const bound = await this.bound(issue, panes, starts);
    if (bound !== undefined) {
      return [{ ...stepFor(issue), step: "held", bound }];
    }
    const name = liveProofName(issue);
    await this.ports.spawn({
      role: "writer",
      name,
      issue,
      worktree: true,
      model: MODEL,
      brief: liveProofBrief(issue, await this.ports.provenance()),
    });
    starts.taken();
    return [{ ...stepFor(issue), step: "spawn-live-proof", pane: name }];
  }

  private async bound(
    issue: number,
    panes: readonly IdeaPane[],
    starts: Starts,
  ): Promise<BoundName | undefined> {
    const others = await this.ports.loopPanes();
    if ([...panes, ...others].some((p) => p.state === "running")) {
      await starts.record(issue, "live-proof");
      return "live-proof";
    }
    return starts.held(issue);
  }
}
