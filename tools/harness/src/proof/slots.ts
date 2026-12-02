export const MAX_BRING_UP = 3;

export interface RehearsalSummary {
  flag: string;
  head: string;
  passed: boolean;
}

export interface OpenHead {
  number: number;
  head: string;
}

export interface SlotCandidate {
  flag: string;
  head: string | undefined;
  openPulls: readonly OpenHead[];
  rehearsals: readonly RehearsalSummary[];
  order: number;
  files: readonly string[];
  edges: readonly string[];
  objects: readonly string[] | undefined;
}

export interface BringUp {
  flags: string[];
}

export interface Exclusion {
  flag: string;
  reason: string;
}

export interface SlotPlan {
  bringUps: BringUp[];
  excluded: Exclusion[];
}

const short = (head: string): string => head.slice(0, 12);

function headlessReason(pulls: readonly OpenHead[]): string {
  if (pulls.length === 0) {
    return "no open pull request is at a single head, so it has no current head to take a slot at; open its pull request, then rehearse that head";
  }
  const competing = pulls
    .map((pull) => `#${pull.number} at ${short(pull.head)}`)
    .join(", ");
  return `its open pull requests reference its items at different heads (${competing}), so it has no single current head; close all but one of them, then rehearse the head that stays`;
}

function reasonOf(candidate: SlotCandidate): string | undefined {
  const { head } = candidate;
  if (head === undefined) {
    return headlessReason(candidate.openPulls);
  }
  const atHead = candidate.rehearsals.filter((record) => record.head === head);
  if (atHead.length === 0) {
    if (candidate.rehearsals.length === 0) {
      return `it has no rehearsal record; run proof rehearse ${candidate.flag} at head ${short(head)}`;
    }
    const older = candidate.rehearsals.map((record) => short(record.head));
    return `its rehearsal is stale: it was recorded at an older head (${older.join(", ")}) than the current head ${short(head)}; rehearse the head again`;
  }
  if (atHead.some((record) => record.passed)) {
    return undefined;
  }
  return `its rehearsal at head ${short(head)} failed; fix the failing part, then rehearse the head again`;
}

function sharesAny(left: readonly string[], right: readonly string[]): boolean {
  const seen = new Set(left);
  return right.some((entry) => seen.has(entry));
}

function independent(left: SlotCandidate, right: SlotCandidate): boolean {
  if (left.objects === undefined || right.objects === undefined) {
    return false;
  }
  return (
    !sharesAny(left.files, right.files) &&
    !sharesAny(left.edges, right.edges) &&
    !sharesAny(left.objects, right.objects)
  );
}

function bySlotOrder(left: SlotCandidate, right: SlotCandidate): number {
  return left.order - right.order || left.flag.localeCompare(right.flag);
}

function takeBringUp(waiting: readonly SlotCandidate[]): {
  group: SlotCandidate[];
  later: SlotCandidate[];
} {
  const group: SlotCandidate[] = [];
  const later: SlotCandidate[] = [];
  for (const candidate of waiting) {
    const joins =
      group.length === 0 ||
      (group.length < MAX_BRING_UP &&
        group.every((member) => independent(member, candidate)));
    if (joins) {
      group.push(candidate);
    } else {
      later.push(candidate);
    }
  }
  return { group, later };
}

export function planSlots(candidates: readonly SlotCandidate[]): SlotPlan {
  const excluded: Exclusion[] = [];
  const eligible: SlotCandidate[] = [];
  for (const candidate of [...candidates].sort(bySlotOrder)) {
    const reason = reasonOf(candidate);
    if (reason === undefined) {
      eligible.push(candidate);
    } else {
      excluded.push({ flag: candidate.flag, reason });
    }
  }

  const bringUps: BringUp[] = [];
  let waiting: readonly SlotCandidate[] = eligible;
  while (waiting.length > 0) {
    const { group, later } = takeBringUp(waiting);
    bringUps.push({ flags: group.map((member) => member.flag) });
    waiting = later;
  }
  return { bringUps, excluded };
}
