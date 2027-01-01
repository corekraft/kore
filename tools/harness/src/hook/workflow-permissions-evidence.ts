const EVIDENCE_JOB = {
  file: "evidence.yml",
  name: "evidence",
  trigger: "workflow_dispatch",
  gate: "github.ref == 'refs/heads/main'",
  environment: "evidence",
  permissions: {
    contents: "read",
    "pull-requests": "write",
    statuses: "write",
  },
} as const;

type Node = { [key: string]: unknown };

const isMap = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function scopeProblems(job: Node): string[] {
  const requested = isMap(job["permissions"]) ? job["permissions"] : {};
  const want = Object.entries(EVIDENCE_JOB.permissions);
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
    `${EVIDENCE_JOB.file}: job ${EVIDENCE_JOB.name} requests ${got || "no scope"}; it must request exactly ${expected.join(", ")}, so drop the rest`,
  ];
}

export function evidenceJobProblems(
  file: string,
  name: string,
  job: unknown,
  on: string[] | null,
): string[] | undefined {
  if (file !== EVIDENCE_JOB.file || name !== EVIDENCE_JOB.name || !isMap(job)) {
    return undefined;
  }
  const problems = scopeProblems(job);
  if (job["if"] !== EVIDENCE_JOB.gate) {
    problems.push(
      `${file}: job ${name} must run only on a main run, so a branch cannot change the workflow it runs; add \`if: ${EVIDENCE_JOB.gate}\``,
    );
  }
  if (job["environment"] !== EVIDENCE_JOB.environment) {
    problems.push(
      `${file}: job ${name} must name the GitHub environment ${EVIDENCE_JOB.environment}, whose deployment branches are limited to main, so GitHub enforces main-only and not only the if line; add \`environment: ${EVIDENCE_JOB.environment}\``,
    );
  }
  if (on !== null && !(on.length === 1 && on[0] === EVIDENCE_JOB.trigger)) {
    problems.push(
      `${file}: job ${name} may write only when ${EVIDENCE_JOB.trigger} is the sole trigger, but ${file} runs on ${on.join(", ") || "no trigger"}; keep only \`on: ${EVIDENCE_JOB.trigger}\``,
    );
  }
  return problems;
}
