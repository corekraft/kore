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
const RESULT = /^(confirmed|refuted)$/;
const ANY = /./;

const REQUIRED = [
  ["result", RESULT, "confirmed, refuted or failed"],
  ["idea", IDEA, "the idea's number, 1 to 6 digits"],
  [
    "commit",
    COMMIT,
    "the full 40-character lowercase hex SHA of the proven head",
  ],
  ["evidence", ANY, "the run's log or ledger reference"],
  ["summary", ANY, "one line saying what was observed"],
] as const;

function failed(cause: string): FailedProof {
  return { result: "failed", cause };
}

function faultsIn(fields: ReadonlyMap<string | undefined, string>): string[] {
  return REQUIRED.flatMap(([name, form, expected]) => {
    const value = fields.get(name);
    if (value !== undefined && form.test(value)) {
      return [];
    }
    const fault = value === undefined ? "missing" : "rejected";
    return [`- ${fault} ${name}: expected ${expected}`];
  });
}

function malformed(faults: readonly string[], report: string): FailedProof {
  return failed(
    ["the proof report is malformed:", ...faults, "", "Report:", report].join(
      "\n",
    ),
  );
}

export function parseProofReport(text: string | undefined): ProofReport {
  if (text === undefined || text.trim() === "") {
    return failed("the proof pane ended without a report");
  }
  const fields = new Map(
    [...text.matchAll(FIELD)].map(([, key, value]) => [key, value as string]),
  );
  if (fields.get("result") === "failed") {
    return failed(text.trim());
  }
  const faults = faultsIn(fields);
  if (faults.length > 0) {
    return malformed(faults, text.trim());
  }
  const path = fields.get("path");
  return {
    result: fields.get("result") as ProvenProof["result"],
    idea: fields.get("idea") as string,
    commit: fields.get("commit") as string,
    evidence: fields.get("evidence") as string,
    summary: fields.get("summary") as string,
    ...(path === undefined ? {} : { path }),
  };
}
