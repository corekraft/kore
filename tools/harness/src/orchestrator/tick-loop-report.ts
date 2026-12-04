export interface ProvenProof {
  result: "confirmed" | "refuted";
  idea: string;
  commit: string;
  evidence: string;
  summary: string;
  path?: string;
}

export interface FailedProof {
  result: "failed";
  cause: string;
}

export type ProofReport = ProvenProof | FailedProof;

const FIELD = /^(result|idea|commit|evidence|summary|path):[ \t]*(\S.*?)\s*$/gm;
const IDEA = /^\d{1,6}$/;
const COMMIT = /^[0-9a-f]{40}$/;

function failed(cause: string): FailedProof {
  return { result: "failed", cause };
}

export function parseProofReport(text: string | undefined): ProofReport {
  if (text === undefined || text.trim() === "") {
    return failed("the proof pane ended without a report");
  }
  const fields = new Map(
    [...text.matchAll(FIELD)].map(([, key, value]) => [key, value as string]),
  );
  const result = fields.get("result");
  const idea = fields.get("idea") ?? "";
  const commit = fields.get("commit") ?? "";
  const evidence = fields.get("evidence");
  const summary = fields.get("summary");
  if (
    (result !== "confirmed" && result !== "refuted") ||
    !IDEA.test(idea) ||
    !COMMIT.test(commit) ||
    evidence === undefined ||
    summary === undefined
  ) {
    return failed(text.trim());
  }
  const path = fields.get("path");
  return {
    result,
    idea,
    commit,
    evidence,
    summary,
    ...(path === undefined ? {} : { path }),
  };
}
