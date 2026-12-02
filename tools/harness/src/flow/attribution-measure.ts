import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

export const COST_KINDS = new Set<string>(["token.usage", "session.launch"]);

export interface Attribution {
  since: string | null;
  events: number;
  withIdea: number;
  withIdeaAndStage: number;
  noRoleShare: number | null;
}

export interface AttributionChecks {
  mergedAt: (own: LedgerEvent[]) => number | undefined;
  hasStage: (event: LedgerEvent, mergedAt: number | undefined) => boolean;
  hasRole: (event: LedgerEvent) => boolean;
}

export function measureAttribution(
  groups: LedgerEvent[][],
  orphans: LedgerEvent[],
  window: Span,
  landed: number | undefined,
  { mergedAt, hasStage, hasRole }: AttributionChecks,
): Attribution {
  if (landed === undefined) {
    return {
      since: null,
      events: 0,
      withIdea: 0,
      withIdeaAndStage: 0,
      noRoleShare: null,
    };
  }
  const counted = (e: LedgerEvent) =>
    !COST_KINDS.has(e.kind) &&
    e.source !== "github" &&
    inWindow(window, time(e)) &&
    time(e) >= landed;
  let withIdea = 0;
  let withIdeaAndStage = 0;
  let sessionEvents = 0;
  let noRole = 0;
  for (const own of groups) {
    const merged = mergedAt(own);
    for (const event of own.filter(counted)) {
      sessionEvents += 1;
      if (!hasRole(event)) {
        noRole += 1;
        continue;
      }
      withIdea += 1;
      withIdeaAndStage += hasStage(event, merged) ? 1 : 0;
    }
  }
  let roleOrphans = 0;
  for (const event of orphans.filter(counted)) {
    sessionEvents += 1;
    if (hasRole(event)) {
      roleOrphans += 1;
    } else {
      noRole += 1;
    }
  }
  return {
    since: new Date(landed).toISOString(),
    events: withIdea + roleOrphans,
    withIdea,
    withIdeaAndStage,
    noRoleShare:
      sessionEvents === 0
        ? null
        : Math.round((noRole / sessionEvents) * 10_000) / 10_000,
  };
}
