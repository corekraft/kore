import { parse } from "yaml";
import {
  type Finding,
  type Node,
  finding,
  isNode,
  readAs,
  unreadable,
  weakerFinding,
} from "./weaker-support.js";

type Level = "none" | "read" | "write";
type Grants = Map<string, Level>;

const EXPRESSION = /\$\{\{([\s\S]*?)\}\}/g;
const SECRET_USE =
  /\bsecrets\b(?:\s*\.\s*([A-Za-z_]\w*)|\s*\[\s*(['"])(.+?)\2\s*\])?/gi;
const RANK: Record<Level, number> = { none: 0, read: 1, write: 2 };
const NO_RIGHTS: Grants = new Map();
const DEFAULT_RIGHTS: Grants = new Map<string, Level>([["*", "write"]]);
const JOB_KEYS_JUDGED_APART = ["steps", "permissions", "secrets"];

const same = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

const keysOf = (a: Node, b: Node): string[] => [
  ...new Set([...Object.keys(a), ...Object.keys(b)]),
];

const without = (node: Node, keys: string[]): Node =>
  Object.fromEntries(
    Object.entries(node).filter(([key]) => !keys.includes(key)),
  );

const asLevel = (value: unknown): Level =>
  value === "none" || value === "read" ? value : "write";

function grantsOf(block: unknown): Grants {
  if (block === null) {
    return NO_RIGHTS;
  }
  if (typeof block === "string") {
    return new Map<string, Level>([
      ["*", block === "read-all" ? "read" : "write"],
    ]);
  }
  if (!isNode(block)) {
    return DEFAULT_RIGHTS;
  }
  return new Map<string, Level>(
    Object.entries(block).map(([scope, value]): [string, Level] => [
      scope,
      asLevel(value),
    ]),
  );
}

const effectiveGrants = (block: unknown, top: unknown): Grants => {
  if (block !== undefined) {
    return grantsOf(block);
  }
  return top === undefined ? DEFAULT_RIGHTS : grantsOf(top);
};

const levelOf = (grants: Grants, scope: string): Level =>
  grants.get(scope) ?? grants.get("*") ?? "none";

function jobsOf(node: Node): Map<string, Node> {
  const jobs = isNode(node["jobs"]) ? node["jobs"] : {};
  return new Map(
    Object.entries(jobs).map(([id, job]): [string, Node] => [
      id,
      isNode(job) ? job : {},
    ]),
  );
}

function baselineGrants(was: Node | undefined, id: string): Grants {
  if (was === undefined) {
    return NO_RIGHTS;
  }
  const job = jobsOf(was).get(id);
  if (job !== undefined) {
    return effectiveGrants(job["permissions"], was["permissions"]);
  }
  return was["permissions"] === undefined
    ? NO_RIGHTS
    : grantsOf(was["permissions"]);
}

function rightFindings(
  path: string,
  was: Node | undefined,
  now: Node,
): Finding[] {
  return [...jobsOf(now)].flatMap(([id, job]) => {
    const before = baselineGrants(was, id);
    const after = effectiveGrants(job["permissions"], now["permissions"]);
    return [...new Set([...before.keys(), ...after.keys()])]
      .filter(
        (scope) => RANK[levelOf(after, scope)] > RANK[levelOf(before, scope)],
      )
      .map((scope) => {
        const from = levelOf(before, scope);
        const to = levelOf(after, scope);
        const label =
          scope === "*" ? "the rights of all scopes" : `the ${scope} right`;
        return finding(
          path,
          "new-right",
          `${path}: in job ${id}, ${label} rises from ${from} to ${to}. Only the owner accepts a new right.`,
        );
      });
  });
}

function stringsIn(value: unknown): string[] {
  if (typeof value === "string") {
    return [value];
  }
  if (Array.isArray(value)) {
    return value.flatMap(stringsIn);
  }
  return isNode(value) ? Object.values(value).flatMap(stringsIn) : [];
}

function secretsOf(value: unknown): Set<string> {
  const names = new Set<string>();
  for (const text of stringsIn(value)) {
    for (const match of text.matchAll(EXPRESSION)) {
      for (const use of (match[1] ?? "").matchAll(SECRET_USE)) {
        const name = use[1] ?? use[3];
        names.add(
          name === undefined
            ? "the whole secrets context"
            : `secrets.${name.toUpperCase()}`,
        );
      }
    }
  }
  const keyed = isNode(value) ? value["secrets"] : undefined;
  if (keyed === "inherit") {
    names.add("secrets: inherit");
  }
  if (isNode(keyed)) {
    for (const key of Object.keys(keyed)) {
      names.add(`secrets.${key.toUpperCase()}`);
    }
  }
  return names;
}

function secretFindings(path: string, was: Node, now: Node): Finding[] {
  const top = (node: Node) => secretsOf(without(node, ["jobs"]));
  const wasJobs = jobsOf(was);
  return [...jobsOf(now)].flatMap(([id, job]) => {
    const known = new Set([...top(was), ...secretsOf(wasJobs.get(id) ?? {})]);
    return [...new Set([...top(now), ...secretsOf(job)])]
      .filter((name) => !known.has(name))
      .map((name) =>
        finding(
          path,
          "new-secret",
          `${path}: job ${id} uses ${name}, which main does not use in that job. Only the owner accepts a new secret.`,
        ),
      );
  });
}

const stepsOf = (job: Node): unknown[] =>
  Array.isArray(job["steps"]) ? job["steps"] : [];

function jobWeakenings(path: string, was: Node, now: Node): Finding[] {
  const after = jobsOf(now);
  return [...jobsOf(was)].flatMap(([id, old]) => {
    const job = after.get(id);
    if (job === undefined) {
      return [weakerFinding(path, `job ${id} is removed`)];
    }
    const newSteps = stepsOf(job);
    const changedStep = stepsOf(old).some(
      (step) => !newSteps.some((next) => same(next, step)),
    );
    const changed = keysOf(old, job).filter(
      (key) =>
        !JOB_KEYS_JUDGED_APART.includes(key) && !same(old[key], job[key]),
    );
    return [
      ...(changedStep ? [`a step of job ${id} is removed or changed`] : []),
      ...(changed.length > 0
        ? [`job ${id} changes ${changed.join(", ")}`]
        : []),
    ].map((reason) => weakerFinding(path, reason));
  });
}

function topWeakenings(path: string, was: Node, now: Node): Finding[] {
  const before = without(was, ["jobs", "permissions"]);
  const after = without(now, ["jobs", "permissions"]);
  const changed = keysOf(before, after).filter(
    (key) => !same(before[key], after[key]),
  );
  return changed.length > 0
    ? [weakerFinding(path, `the workflow changes ${changed.join(", ")}`)]
    : [];
}

export function judgeWorkflow(
  path: string,
  was: string | undefined,
  now: string | undefined,
): Finding[] {
  if (now === undefined) {
    return was === undefined
      ? []
      : [weakerFinding(path, "the workflow file is removed")];
  }
  const head = readAs(parse, now);
  const main = was === undefined ? {} : readAs(parse, was);
  if (head === undefined) {
    return [unreadable(path, "head")];
  }
  if (main === undefined) {
    return [unreadable(path, "main")];
  }
  return [
    ...rightFindings(path, was === undefined ? undefined : main, head),
    ...secretFindings(path, main, head),
    ...(was === undefined
      ? []
      : [
          ...jobWeakenings(path, main, head),
          ...topWeakenings(path, main, head),
        ]),
  ];
}
