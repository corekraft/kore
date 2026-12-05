import { sectionIn } from "./section.js";
import { EVIDENCE_STATUS } from "./status.js";

export interface EvidenceStatusRead {
  sha: string;
  state: string;
}

export interface EvidenceLink {
  link: string | undefined;
  reason: string | undefined;
}

export interface MergedEvidenceInput {
  repo: string;
  number: number;
  head: string;
  body: string;
  status: EvidenceStatusRead | undefined;
}

function fieldOf(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

export function evidenceStatusOf(
  commit: unknown,
): EvidenceStatusRead | undefined {
  const sha = fieldOf(commit, "oid");
  const contexts = fieldOf(fieldOf(commit, "status"), "contexts");
  if (typeof sha !== "string" || !Array.isArray(contexts)) {
    return undefined;
  }
  const entry = contexts.find(
    (context: unknown) => fieldOf(context, "context") === EVIDENCE_STATUS,
  );
  const state = fieldOf(entry, "state");
  return typeof state === "string"
    ? { sha, state: state.toLowerCase() }
    : undefined;
}

const short = (sha: string): string => sha.slice(0, 12);

const noLink = (reason: string): EvidenceLink => ({
  link: undefined,
  reason,
});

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
