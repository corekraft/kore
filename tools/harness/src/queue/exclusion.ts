import type { IdeaRecord } from "../idea/index.js";
import {
  isTrusted,
  type AuthorTrust,
  type MarkerAuthor,
} from "../marker-author/index.js";
import {
  GRILL_PREFIX,
  IDEA_MARKER,
  PAUSED_LABEL,
  READY_LABEL,
  SPEC_LABEL,
} from "./labels.js";

export type ExclusionReason =
  | "not-ready"
  | "assigned"
  | "paused"
  | "spec"
  | "blocked"
  | "sub-issue"
  | "grilling-source"
  | "idea-outcome"
  | "idea-missing";

export interface FrontierIssue {
  number: number;
  title: string;
  body: string;
  author?: MarkerAuthor | null;
  labels: readonly string[];
  assignees: number;
  openBlockers: number;
  subIssues: number;
  createdAt: string;
}

export function exclusionOf(
  issue: FrontierIssue,
  idea: IdeaRecord | undefined,
  trust: AuthorTrust | undefined,
): ExclusionReason | undefined {
  if (!issue.labels.includes(READY_LABEL)) {
    return "not-ready";
  }
  if (issue.assignees > 0) {
    return "assigned";
  }
  if (issue.labels.includes(PAUSED_LABEL)) {
    return "paused";
  }
  if (issue.labels.includes(SPEC_LABEL)) {
    return "spec";
  }
  if (issue.openBlockers > 0) {
    return "blocked";
  }
  if (issue.subIssues > 0) {
    return "sub-issue";
  }
  const body = issue.body.trimStart();
  if (body.startsWith(GRILL_PREFIX) && isTrusted(issue, trust)) {
    return "grilling-source";
  }
  if (body.startsWith(IDEA_MARKER) && isTrusted(issue, trust)) {
    if (idea === undefined) {
      return "idea-missing";
    }
    if (idea.outcome !== undefined) {
      return "idea-outcome";
    }
  }
  return undefined;
}
