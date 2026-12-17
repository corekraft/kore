const COCKPIT_JOB = {
  file: "cockpit-publish.yml",
  name: "publish",
  gate: "github.ref == 'refs/heads/main' && vars.COCKPIT_PUBLISH == 'true'",
  permissions: {
    "id-token": "write",
    contents: "read",
    issues: "read",
    "pull-requests": "read",
  },
  triggers: ["schedule", "push", "workflow_dispatch"],
} as const;

const PUSH_BRANCHES = /^\[\s*(main|"main"|'main')\s*\]$/;

type Node = { [key: string]: string | Node };

const isMap = (value: unknown): value is Node =>
  typeof value === "object" && value !== null;

function scopeProblems(job: Node): string[] {
  const requested = isMap(job["permissions"]) ? job["permissions"] : {};
  const want = Object.entries(COCKPIT_JOB.permissions);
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
    `${COCKPIT_JOB.file}: job ${COCKPIT_JOB.name} requests ${got || "no scope"}; it must request exactly ${expected.join(", ")}, so drop the rest`,
  ];
}

export function cockpitJobProblems(
  file: string,
  name: string,
  job: unknown,
): string[] | undefined {
  if (file !== COCKPIT_JOB.file || name !== COCKPIT_JOB.name || !isMap(job)) {
    return undefined;
  }
  const problems = scopeProblems(job);
  if (job["if"] !== COCKPIT_JOB.gate) {
    problems.push(
      `${file}: job ${name} must run only on a main run with the switch on, so a manual run from a branch gets no token; set \`if: ${COCKPIT_JOB.gate}\``,
    );
  }
  return problems;
}

function triggerNames(on: string | Node | undefined): string[] {
  if (isMap(on)) {
    return Object.keys(on);
  }
  return String(on ?? "")
    .replace(/[[\]]/g, "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

function pushOnlyOnMain(on: string | Node | undefined): boolean {
  if (!isMap(on)) {
    return false;
  }
  const push = on["push"];
  if (!isMap(push) || Object.keys(push).length !== 1) {
    return false;
  }
  const branches = push["branches"];
  return typeof branches === "string" && PUSH_BRANCHES.test(branches);
}

export function cockpitTriggerProblems(
  file: string,
  on: string | Node | undefined,
): string[] {
  if (file !== COCKPIT_JOB.file) {
    return [];
  }
  const names = triggerNames(on);
  const allowed: readonly string[] = COCKPIT_JOB.triggers;
  const problems = names
    .filter((trigger) => !allowed.includes(trigger))
    .map(
      (trigger) =>
        `${file}: must not run on ${trigger}; it may run only on schedule, push to main and workflow_dispatch, so remove the trigger`,
    );
  if (names.includes("push") && !pushOnlyOnMain(on)) {
    problems.push(
      `${file}: push must run only on main; write \`push:\` with \`branches: [main]\` and no other key`,
    );
  }
  return problems;
}
