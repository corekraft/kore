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

function faultsIn(report: Partial<Record<string, string>>): string[] {
  return REQUIRED.flatMap(([name, form, expected]) => {
    const value = report[name];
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

function isProven(
  report: Partial<Record<string, string>>,
  faults: readonly string[],
): report is Omit<ProvenProof, "path"> & { path?: string } {
  return faults.length === 0;
}

export function parseProofReport(text: string | undefined): ProofReport {
  if (text === undefined || text.trim() === "") {
    return failed("the proof pane ended without a report");
  }
  const report: Partial<Record<string, string>> = Object.fromEntries(
    [...text.matchAll(FIELD)].map(([, key, value]) => [key, value as string]),
  );
  if (report["result"] === "failed") {
    return failed(text.trim());
  }
  const faults = faultsIn(report);
  if (!isProven(report, faults)) {
    return malformed(faults, text.trim());
  }
  const { result, idea, commit, evidence, summary, path } = report;
  return {
    result,
    idea,
    commit,
    evidence,
    summary,
    ...(path === undefined ? {} : { path }),
  };
}
