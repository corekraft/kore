import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { stageStamp, stampedStages } from "./stamped-stage.js";
import {
  APPROVAL_LABEL,
  GITHUB_STAGES,
  MAIN_SESSION_STAGE,
  ROLE_STAGES,
  type Stage,
} from "./stages.js";

export type { Stage };

function roleOf(event: LedgerEvent) {
  for (const name of [event.agent, event.pane, event.session]) {
    const role = name?.split("-").at(-1);
    if (role !== undefined && Object.hasOwn(ROLE_STAGES, role)) {
      return ROLE_STAGES[role];
    }
  }
  return undefined;
}

export function roleResolver(events: LedgerEvent[]) {
  const stamps = stampedStages(events);
  return (event: LedgerEvent): boolean =>
    stageStamp(event, stamps) !== undefined || roleOf(event) !== undefined;
}

export function stageResolver(events: LedgerEvent[]) {
  const stamps = stampedStages(events);
  return (event: LedgerEvent, mergedAt: number | undefined) => {
    const github = GITHUB_STAGES[event.kind];
    if (github !== undefined) {
      return github;
    }
    if (event.kind === "issue.labelled") {
      return event.label === APPROVAL_LABEL ? "await approval" : undefined;
    }
    const stamped = stageStamp(event, stamps);
    if (stamped !== undefined) {
      return stamped;
    }
    const role = roleOf(event);
    if (role !== undefined) {
      const gate = role.after === "pr.merged" ? mergedAt : undefined;
      const open =
        role.after === undefined || (gate !== undefined && time(event) >= gate);
      return open ? role.stage : undefined;
    }
    return event.agent === undefined && event.source === "claude"
      ? MAIN_SESSION_STAGE
      : undefined;
  };
}

export function tokenStageResolver(events: LedgerEvent[]) {
  const stamps = stampedStages(events);
  return (event: LedgerEvent): Stage =>
    stageStamp(event, stamps) ?? roleOf(event)?.stage ?? MAIN_SESSION_STAGE;
}
