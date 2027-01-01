const ISSUE_JOB = {
  file: "nightly.yml",
  name: "failure-issue",
  needs: ["integration", "live"],
  gate: "always() && (github.event_name == 'schedule' || github.event_name == 'workflow_dispatch') && github.ref == 'refs/heads/main'",
  permissions: { issues: "write", actions: "read", contents: "read" },
} as const;

type Node = { [key: string]: unknown };

const isMap = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const needsOf = (value: unknown): string[] | undefined => {
  if (Array.isArray(value)) {
    return value
      .map(String)
      .map((name) => name.trim())
      .sort();
  }
  if (typeof value !== "string") {
    return undefined;
  }
  const flow = /^\[(.*)\]$/.exec(value.trim());
  const names = flow ? (flow[1] ?? "").split(",") : [value];
  return names.map((name) => name.trim()).sort();
};

export function issueJobProblems(
  file: string,
  name: string,
  job: unknown,
): string[] | undefined {
  if (file !== ISSUE_JOB.file || name !== ISSUE_JOB.name || !isMap(job)) {
    return undefined;
  }
  const requested = isMap(job["permissions"]) ? job["permissions"] : {};
  const want = Object.entries(ISSUE_JOB.permissions);
  const exact =
    Object.keys(requested).length === want.length &&
    want.every(([scope, level]) => requested[scope] === level);
  const problems: string[] = [];
  if (!exact) {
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
    problems.push(
      `${file}: job ${ISSUE_JOB.name} requests ${got || "no scope"}; it must request exactly ${expected.join(", ")}, so drop the rest`,
    );
  }
  const gotNeeds = needsOf(job["needs"]);
  if (
    gotNeeds === undefined ||
    gotNeeds.join(" ") !== [...ISSUE_JOB.needs].sort().join(" ")
  ) {
    problems.push(
      `${file}: job ${ISSUE_JOB.name} must wait for the ${ISSUE_JOB.needs.join(" and ")} jobs; add \`needs: [${ISSUE_JOB.needs.join(", ")}]\``,
    );
  }
  if (job["if"] !== ISSUE_JOB.gate) {
    problems.push(
      `${file}: job ${ISSUE_JOB.name} must run on the scheduled main run, after a failure or success; add \`if: ${ISSUE_JOB.gate}\``,
    );
  }
  return problems;
}
