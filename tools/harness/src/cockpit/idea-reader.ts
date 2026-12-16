export type GlanceStage =
  "refine" | "approved" | "building" | "merged" | "outcome";

export type GlanceState =
  | "queued"
  | "building"
  | "merged-unproven"
  | "worked"
  | "did-not-work"
  | "unclear";

export interface IssueFact {
  labels: readonly string[];
}

export interface PullFact {
  state: "open" | "merged" | "closed";
}

export interface IdeaSource {
  issue: IssueFact | null;
  pulls: readonly PullFact[];
}

export interface IdeaReading {
  stage: GlanceStage;
  state: GlanceState;
}

const READY_LABEL = "ready-for-agent";

const OUTCOME_STATES: ReadonlyMap<string, GlanceState> = new Map([
  ["outcome:confirmed", "worked"],
  ["outcome:refuted", "did-not-work"],
  ["outcome:inconclusive", "unclear"],
]);

export function readIdea(source: IdeaSource): IdeaReading {
  const { issue, pulls } = source;
  if (issue === null || !issue.labels.includes(READY_LABEL)) {
    return { stage: "refine", state: "queued" };
  }
  const outcome = outcomeOf(issue.labels);
  if (outcome !== null) {
    return { stage: "outcome", state: outcome };
  }
  if (pulls.some((pull) => pull.state === "merged")) {
    return { stage: "merged", state: "merged-unproven" };
  }
  if (pulls.some((pull) => pull.state === "open")) {
    return { stage: "building", state: "building" };
  }
  return { stage: "approved", state: "queued" };
}

function outcomeOf(labels: readonly string[]): GlanceState | null {
  const label = labels.find((name) => OUTCOME_STATES.has(name));
  return label === undefined ? null : (OUTCOME_STATES.get(label) ?? null);
}
