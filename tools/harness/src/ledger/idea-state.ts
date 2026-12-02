import type { LedgerEvent } from "./schema.js";

const APPROVED_LABEL = "ready-for-agent";
const NEEDS_INFO_LABEL = "needs-info";

export interface IdeaState {
  idea: string;
  state: string;
  at: string;
}

type Set = Pick<IdeaState, "idea" | "state">;

function set(idea: string | undefined, state: string): Set | undefined {
  return idea === undefined ? undefined : { idea, state };
}

function stateOf(
  event: LedgerEvent,
  ideaOfPull: ReadonlyMap<number, string>,
): Set | undefined {
  const viaPull =
    event.number === undefined ? undefined : ideaOfPull.get(event.number);
  switch (event.kind) {
    case "idea.filed":
      return set(event.idea, "filed");
    case "decision.routed":
      return set(event.idea, "reserved");
    case "pr.opened":
      return set(event.idea, "pr-open");
    case "pr.linked":
      return set(viaPull, "pr-open");
    case "send-back":
      return set(viaPull, "sent-back");
    case "pr.merged":
      return set(event.idea ?? viaPull, "merged");
    case "outcome":
      return event.label === undefined
        ? undefined
        : set(event.idea, event.label);
    case "issue.labelled": {
      if (event.number === undefined) {
        return undefined;
      }
      if (event.label === APPROVED_LABEL) {
        return set(`#${event.number}`, "approved");
      }
      if (event.label === NEEDS_INFO_LABEL) {
        return set(`#${event.number}`, "needs-info");
      }
      return undefined;
    }
    default:
      return undefined;
  }
}

export function ideaStates(events: readonly LedgerEvent[]): IdeaState[] {
  const ideaOfPull = new Map<number, string>();
  for (const event of events) {
    if (
      (event.kind === "pr.opened" || event.kind === "pr.merged") &&
      event.idea !== undefined &&
      event.number !== undefined
    ) {
      ideaOfPull.set(event.number, event.idea);
    }
  }
  const ordered = [...events].sort(
    (a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt),
  );
  const states: IdeaState[] = [];
  for (const event of ordered) {
    const found = stateOf(event, ideaOfPull);
    if (found !== undefined) {
      states.push({ ...found, at: event.occurredAt });
    }
  }
  return states;
}

export function firstIdeaStateChange(
  events: readonly LedgerEvent[],
  since: string,
  only?: string,
): IdeaState | undefined {
  const start = Date.parse(since);
  const current = new Map<string, string>();
  for (const state of ideaStates(events)) {
    if (Date.parse(state.at) < start) {
      current.set(state.idea, state.state);
      continue;
    }
    if (only !== undefined && state.idea !== only) {
      continue;
    }
    if (current.get(state.idea) !== state.state) {
      return state;
    }
    current.set(state.idea, state.state);
  }
  return undefined;
}
