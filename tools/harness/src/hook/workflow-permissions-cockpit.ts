import { scalarText, unreadableOn } from "./workflow-permissions-on.js";

const GATE =
  "github.ref == 'refs/heads/main' && vars.COCKPIT_PUBLISH == 'true'";

type CockpitEntry = {
  readonly file: string;
  readonly name: string;
  readonly gate: string;
  readonly permissions: Readonly<Record<string, string>>;
  readonly triggers: readonly string[];
  readonly triggerPhrase: string;
};

const COCKPIT_PUBLISH: CockpitEntry = {
  file: "cockpit-publish.yml",
  name: "publish",
  gate: GATE,
  permissions: {
    "id-token": "write",
    contents: "read",
    issues: "read",
    "pull-requests": "read",
  },
  triggers: ["schedule", "push", "workflow_dispatch"],
  triggerPhrase: "schedule, push to main and workflow_dispatch",
};

const COCKPIT_LANE_POST: CockpitEntry = {
  file: "cockpit-lane-post.yml",
  name: "post",
  gate: GATE,
  permissions: {
    "id-token": "write",
    contents: "read",
  },
  triggers: ["workflow_dispatch"],
  triggerPhrase: "workflow_dispatch",
};

const COCKPIT_FACTORY_POST: CockpitEntry = {
  ...COCKPIT_LANE_POST,
  file: "cockpit-factory-post.yml",
};

const COCKPIT_ENTRIES: readonly CockpitEntry[] = [
  COCKPIT_PUBLISH,
  COCKPIT_LANE_POST,
  COCKPIT_FACTORY_POST,
];

type Node = { [key: string]: unknown };

const isMap = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function scopeProblems(entry: CockpitEntry, job: Node): string[] {
  const requested = isMap(job["permissions"]) ? job["permissions"] : {};
  const want = Object.entries(entry.permissions);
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
    `${entry.file}: job ${entry.name} requests ${got || "no scope"}; it must request exactly ${expected.join(", ")}, so drop the rest`,
  ];
}

export function cockpitJobProblems(
  file: string,
  name: string,
  job: unknown,
): string[] | undefined {
  const entry = COCKPIT_ENTRIES.find(
    (candidate) => candidate.file === file && candidate.name === name,
  );
  if (entry === undefined || !isMap(job)) {
    return undefined;
  }
  const problems = scopeProblems(entry, job);
  if (job["if"] !== entry.gate) {
    problems.push(
      `${file}: job ${name} must run only on a main run with the switch on, so a manual run from a branch gets no token; set \`if: ${entry.gate}\``,
    );
  }
  return problems;
}

function triggerNames(on: unknown): string[] | null {
  if (isMap(on)) {
    return Object.keys(on);
  }
  if (Array.isArray(on)) {
    const names = on.map(scalarText);
    if (names.some((trigger) => trigger === undefined)) {
      return null;
    }
    return names
      .filter((trigger): trigger is string => trigger !== undefined)
      .map((trigger) => trigger.trim())
      .filter(Boolean);
  }
  const text = scalarText(on);
  if (text === undefined) {
    return null;
  }
  return text
    .replace(/[[\]]/g, "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

function pushOnlyOnMain(on: unknown): boolean {
  if (!isMap(on)) {
    return false;
  }
  const push = on["push"];
  if (!isMap(push) || Object.keys(push).length !== 1) {
    return false;
  }
  const branches = push["branches"];
  return (
    Array.isArray(branches) && branches.length === 1 && branches[0] === "main"
  );
}

export function cockpitTriggerProblems(
  file: string,
  on: unknown,
  line = "on",
): string[] {
  const entry = COCKPIT_ENTRIES.find((candidate) => candidate.file === file);
  if (entry === undefined) {
    return [];
  }
  const names = triggerNames(on);
  if (names === null) {
    return [unreadableOn(file, line)];
  }
  const problems = names
    .filter((trigger) => !entry.triggers.includes(trigger))
    .map(
      (trigger) =>
        `${file}: must not run on ${trigger}; it may run only on ${entry.triggerPhrase}, so remove the trigger`,
    );
  if (
    entry.triggers.includes("push") &&
    names.includes("push") &&
    !pushOnlyOnMain(on)
  ) {
    problems.push(
      `${file}: push must run only on main; write \`push:\` with \`branches: [main]\` and no other key`,
    );
  }
  return problems;
}
