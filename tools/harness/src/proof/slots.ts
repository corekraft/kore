// The kore-vps bring-up order for rehearsed flags (plan 18, Step 3; ADR 0194): which flags take a slot, in what order, and which share one bring-up. Pure: the caller reads the rehearsal records, the open pull requests, the work graph and the lanes; nothing here reads or writes.

/** The most flags one bring-up proves; ADR 0194 proves two or three per cluster bring-up. */
export const MAX_BRING_UP = 3;

/** One rehearsal record, reduced to what the slot order reads. */
export interface RehearsalSummary {
  flag: string;
  /** The head commit the rehearsal ran at, as a full SHA. */
  head: string;
  /** Every test exited 0, the flag-off render matched main's, and the flag-on render completed. */
  passed: boolean;
}

/** An open pull request that refs one of a flag's items: its number and the head it is at. */
export interface OpenHead {
  number: number;
  head: string;
}

/** One rehearsed flag with what it needs to take a slot, read by the caller. */
export interface SlotCandidate {
  flag: string;
  /** The flag's current head: the head of its single open pull request, or undefined when it has none or more than one. */
  head: string | undefined;
  /** Every open pull request that refs one of the flag's items, in the order the caller read them; more than one head leaves the flag with no current head. */
  openPulls: readonly OpenHead[];
  /** Every rehearsal recorded for the flag, at any head. */
  rehearsals: readonly RehearsalSummary[];
  /** The flag's place in the lanes-ready order; a lower number goes first. */
  order: number;
  /** The paths the flag's chain changes. */
  files: readonly string[];
  /** The dependency edges of the flag's chain, each as `blocker>blocked`. */
  edges: readonly string[];
  /** The rendered objects of the flag-on render, each as `kind/namespace/name`; undefined when the rehearsal record holds none, so disjointness cannot be shown. */
  objects: readonly string[] | undefined;
}

export interface BringUp {
  /** The flags proven together, in slot order. A bring-up of more than one that fails is re-run one at a time, in this order. */
  flags: string[];
}

export interface Exclusion {
  flag: string;
  /** Why the flag takes no slot, and what to do about it. */
  reason: string;
}

export interface SlotPlan {
  bringUps: BringUp[];
  excluded: Exclusion[];
}

const short = (head: string): string => head.slice(0, 12);

/** Why a flag with no single head has none: no open pull request, or open ones at different heads, which are named. */
function headlessReason(pulls: readonly OpenHead[]): string {
  if (pulls.length === 0) {
    return "no open pull request is at a single head, so it has no current head to take a slot at; open its pull request, then rehearse that head";
  }
  const competing = pulls
    .map((pull) => `#${pull.number} at ${short(pull.head)}`)
    .join(", ");
  return `its open pull requests reference its items at different heads (${competing}), so it has no single current head; close all but one of them, then rehearse the head that stays`;
}

/** Why a candidate takes no slot, or undefined when it qualifies: a passing rehearsal at its current head. */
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

/** Whether two lists share an entry. */
function sharesAny(left: readonly string[], right: readonly string[]): boolean {
  const seen = new Set(left);
  return right.some((entry) => seen.has(entry));
}

/**
 * Whether two flags may share a bring-up: their chains share no file and no edge, and their
 * rendered objects are both known and disjoint. Unknown objects are never disjoint.
 */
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

/** Lower order first, then flag name, so the order is the same for the same input. */
function bySlotOrder(left: SlotCandidate, right: SlotCandidate): number {
  return left.order - right.order || left.flag.localeCompare(right.flag);
}

/**
 * One bring-up from the waiting flags in order: the first waiting flag starts it, and each later
 * flag joins when it is independent of every flag already in it, up to MAX_BRING_UP. The rest wait.
 */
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

/**
 * The bring-up order. Each bring-up starts with the first flag still waiting, then takes each
 * later flag that is independent of every flag already in it, up to MAX_BRING_UP. A flag that
 * cannot join waits for a later bring-up, keeping its place in the order.
 */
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
