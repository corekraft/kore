// The evidence link of a merged pull request in the two-way digest (plan 18, #2473): the kore/evidence
// status on its merged head links the pull request's Evidence section. Pure: the caller reads the
// status through gh and hands it in; nothing here reads GitHub.
import { sectionIn } from "./section.js";
import { EVIDENCE_STATUS } from "./status.js";

/** The kore/evidence status of one commit: the commit it is on, and the state of its entry. */
export interface EvidenceStatusRead {
  sha: string;
  state: string;
}

/** A merged pull request's evidence: the link when it has one, else the reason it has none, for --json. */
export interface EvidenceLink {
  /** The link to the pull request's Evidence section; undefined when there is none. */
  link: string | undefined;
  /** Why there is no link; undefined when there is one. */
  reason: string | undefined;
}

export interface MergedEvidenceInput {
  /** The `owner/name` the link points into. */
  repo: string;
  number: number;
  /** The head commit the pull request merged with. */
  head: string;
  /** The pull request body, as it stands. */
  body: string;
  /** The kore/evidence status read on the merged head; undefined when the head has none. */
  status: EvidenceStatusRead | undefined;
}

/** A field of one parsed gh JSON value, or undefined when the value is not an object. */
function fieldOf(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

/**
 * The kore/evidence status of a commit's combined status, as gh api prints it: the commit it is on and
 * the state of its kore/evidence entry. Undefined when the response is not an object, has no sha, or
 * holds no kore/evidence entry.
 */
export function evidenceStatusOf(raw: unknown): EvidenceStatusRead | undefined {
  const sha = fieldOf(raw, "sha");
  const statuses = fieldOf(raw, "statuses");
  if (typeof sha !== "string" || !Array.isArray(statuses)) {
    return undefined;
  }
  const entry = statuses.find(
    (status: unknown) => fieldOf(status, "context") === EVIDENCE_STATUS,
  );
  const state = fieldOf(entry, "state");
  return typeof state === "string" ? { sha, state } : undefined;
}

const short = (sha: string): string => sha.slice(0, 12);

const noLink = (reason: string): EvidenceLink => ({
  link: undefined,
  reason,
});

/**
 * The link to a merged pull request's Evidence section: given when its body has a section and the
 * kore/evidence status on its merged head succeeded. Otherwise no link, and the reason: no section,
 * no status on the merged head, the status on another commit, or a status that is not success.
 */
export function evidenceLinkOf(input: MergedEvidenceInput): EvidenceLink {
  if (sectionIn(input.body) === undefined) {
    return noLink("the body has no Evidence section");
  }
  const status = input.status;
  if (status === undefined) {
    return noLink(
      `no ${EVIDENCE_STATUS} status on the merged head ${short(input.head)}`,
    );
  }
  if (status.sha !== input.head) {
    return noLink(
      `the ${EVIDENCE_STATUS} status is on ${short(status.sha)}, not the merged head ${short(input.head)}`,
    );
  }
  if (status.state !== "success") {
    return noLink(
      `the ${EVIDENCE_STATUS} status on the merged head is ${status.state}, not success`,
    );
  }
  return {
    link: `https://github.com/${input.repo}/pull/${input.number}#evidence`,
    reason: undefined,
  };
}
