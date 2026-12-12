import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./self-change-flag.js";
import { verdictHeads } from "./verdict-carry.js";
import type { Trail, TrailScope } from "./verdict-trail.js";

export interface Carry {
  readonly from: string;
  readonly to: string;
  readonly outcome: "would carry" | "carried";
}

const VERDICT_CARRY_FLAG = "verdict-carry";

type Row = Readonly<Record<string, unknown>>;

function textField(record: Row, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

function earlierHeadsOf(trail: Trail, head: string): string[] {
  const heads = new Set<string>([
    ...trail.approvals.map((approval) => approval.commit),
    ...trail.sendBacks.map((sent) => sent.head),
  ]);
  heads.delete(head);
  return [...heads];
}

function movedOnto(
  trail: Trail,
  head: string,
  carried: readonly string[],
): Pick<Trail, "approvals" | "sendBacks"> {
  const moved = (commit: string): boolean => carried.includes(commit);
  return {
    approvals: trail.approvals.map((approval) =>
      approval.kind === "judge" && moved(approval.commit)
        ? { ...approval, commit: head, carriedFrom: approval.commit }
        : approval,
    ),
    sendBacks: trail.sendBacks.map((sent) =>
      moved(sent.head) ? { ...sent, head, carriedFrom: sent.head } : sent,
    ),
  };
}

function movedHeads(trail: Trail, carried: readonly string[]): string[] {
  return carried.filter(
    (commit) =>
      trail.approvals.some(
        (approval) => approval.kind === "judge" && approval.commit === commit,
      ) || trail.sendBacks.some((sent) => sent.head === commit),
  );
}

export async function carriedTrail(
  context: CommandContext,
  scope: Pick<TrailScope, "root" | "repo">,
  trail: Trail,
  record: Row,
): Promise<Trail> {
  const base = textField(record, "baseRefName");
  const head = textField(record, "headRefOid");
  if (base === undefined || head === undefined) {
    return trail;
  }
  const earlierHeads = earlierHeadsOf(trail, head);
  if (earlierHeads.length === 0) {
    return trail;
  }
  const on = await localFlagOn(context.deps.fs, scope.root, VERDICT_CARRY_FLAG);
  const heads = await verdictHeads(context.deps.runner, {
    root: scope.root,
    repo: scope.repo,
    base,
    head,
    earlierHeads,
    carryOn: true,
    fetchFirst: on,
    warn: (line) => context.deps.stderr(`${line}\n`),
  });
  const carried = heads.filter((earlier) => earlier !== head);
  const carries = movedHeads(trail, carried).map((from): Carry => ({
    from,
    to: head,
    outcome: on ? "carried" : "would carry",
  }));
  if (!on) {
    return { ...trail, carries };
  }
  return { ...trail, ...movedOnto(trail, head, carried), carries };
}
