const MAIN_GATE = "github.ref == 'refs/heads/main'";

const ISSUE_JOB = {
  file: "nightly.yml",
  name: "failure-issue",
  needs: "integration",
  gate: "always() && (github.event_name == 'schedule' || github.event_name == 'workflow_dispatch') && github.ref == 'refs/heads/main'",
  permissions: { issues: "write", actions: "read", contents: "read" },
} as const;

const EVIDENCE_JOB = {
  file: "evidence.yml",
  name: "evidence",
  trigger: "workflow_dispatch",
  gate: MAIN_GATE,
  permissions: {
    contents: "read",
    "pull-requests": "write",
    statuses: "write",
  },
} as const;

export type Node = { [key: string]: string | Node };

export const isMap = (value: unknown): value is Node =>
  typeof value === "object" && value !== null;

function exactScopeProblems(
  file: string,
  name: string,
  job: Node,
  want: readonly (readonly [string, string])[],
): string[] {
  const requested = isMap(job["permissions"]) ? job["permissions"] : {};
  const exact =
    Object.keys(requested).length === want.length &&
    want.every(([scope, level]) => requested[scope] === level);
  if (exact) {
    return [];
  }
  const declared = job["permissions"];
  const got =
    typeof declared === "string"
      ? declared
      : Object.entries(requested)
          .map(([scope, level]) =>
            typeof level === "string" ? `${scope}: ${level}` : scope,
          )
          .join(", ");
  const expected = want.map(([scope, level]) => `${scope}: ${level}`);
  return [
    `${file}: job ${name} requests ${got || "no scope"}; it must request exactly ${expected.join(", ")}, so drop the rest`,
  ];
}

function issueJobProblems(file: string, job: Node): string[] {
  const problems = exactScopeProblems(
    file,
    ISSUE_JOB.name,
    job,
    Object.entries(ISSUE_JOB.permissions),
  );
  if (job["needs"] !== ISSUE_JOB.needs) {
    problems.push(
      `${file}: job ${ISSUE_JOB.name} must wait for the ${ISSUE_JOB.needs} job; add \`needs: ${ISSUE_JOB.needs}\``,
    );
  }
  if (job["if"] !== ISSUE_JOB.gate) {
    problems.push(
      `${file}: job ${ISSUE_JOB.name} must run on the scheduled main run, after a failure or success; add \`if: ${ISSUE_JOB.gate}\``,
    );
  }
  return problems;
}

function evidenceJobProblems(
  file: string,
  job: Node,
  on: string[] | null,
): string[] {
  const problems = exactScopeProblems(
    file,
    EVIDENCE_JOB.name,
    job,
    Object.entries(EVIDENCE_JOB.permissions),
  );
  if (job["if"] !== EVIDENCE_JOB.gate) {
    problems.push(
      `${file}: job ${EVIDENCE_JOB.name} must run only on a main run, so a branch cannot change the workflow it runs; add \`if: ${EVIDENCE_JOB.gate}\``,
    );
  }
  if (on !== null && !(on.length === 1 && on[0] === EVIDENCE_JOB.trigger)) {
    problems.push(
      `${file}: job ${EVIDENCE_JOB.name} may write only when ${EVIDENCE_JOB.trigger} is the sole trigger, but ${file} runs on ${on.join(", ") || "no trigger"}; keep only \`on: ${EVIDENCE_JOB.trigger}\``,
    );
  }
  return problems;
}

export function namedJobProblems(
  file: string,
  name: string,
  job: unknown,
  on: string[] | null,
): string[] | undefined {
  if (!isMap(job)) {
    return undefined;
  }
  if (file === ISSUE_JOB.file && name === ISSUE_JOB.name) {
    return issueJobProblems(file, job);
  }
  if (file === EVIDENCE_JOB.file && name === EVIDENCE_JOB.name) {
    return evidenceJobProblems(file, job, on);
  }
  return undefined;
}
