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

interface Doc {
  text: string;
  node: Node;
}

const EXPRESSION = /\$\{\{([\s\S]*?)\}\}/g;
const SECRET_USE =
  /\bsecrets\b(?:\s*\.\s*([A-Za-z_]\w*)|\s*\[\s*(['"])(.+?)\2\s*\])?/g;
const RANK: Record<Level, number> = { none: 0, read: 1, write: 2 };
const NO_RIGHTS: Grants = new Map();
const DEFAULT_RIGHTS: Grants = new Map<string, Level>([["*", "write"]]);
const EMPTY_NODE: Node = {};

const same = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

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
  const raised = new Map<
    string,
    { scope: string; from: Level; to: Level; jobs: string[] }
  >();
  for (const [id, job] of jobsOf(now)) {
    const before = baselineGrants(was, id);
    const after = effectiveGrants(job["permissions"], now["permissions"]);
    for (const scope of new Set([...before.keys(), ...after.keys()])) {
      const from = levelOf(before, scope);
      const to = levelOf(after, scope);
      if (RANK[to] > RANK[from]) {
        const key = `${scope} ${from} ${to}`;
        const entry = raised.get(key) ?? { scope, from, to, jobs: [] };
        entry.jobs.push(id);
        raised.set(key, entry);
      }
    }
  }
  return [...raised.values()].map(({ scope, from, to, jobs }) => {
    const where =
      jobs.length === 1 ? `job ${jobs[0]}` : `jobs ${jobs.join(", ")}`;
    const label =
      scope === "*" ? "the rights of all scopes" : `the ${scope} right`;
    return finding(
      path,
      "new-right",
      `${path}: in ${where}, ${label} rises from ${from} to ${to}. Only the user accepts a new right.`,
    );
  });
}

function secretNames(doc: Doc): Set<string> {
  const names = new Set<string>();
  for (const expression of doc.text.matchAll(EXPRESSION)) {
    for (const use of (expression[1] ?? "").matchAll(SECRET_USE)) {
      const name = use[1] ?? use[3];
      names.add(
        name === undefined ? "the whole secrets context" : `secrets.${name}`,
      );
    }
  }
  for (const job of jobsOf(doc.node).values()) {
    const secrets = job["secrets"];
    if (secrets === "inherit") {
      names.add("secrets: inherit");
    }
    if (isNode(secrets)) {
      for (const key of Object.keys(secrets)) {
        names.add(`secrets.${key}`);
      }
    }
  }
  return names;
}

function secretFindings(path: string, was: Doc, now: Doc): Finding[] {
  const known = secretNames(was);
  return [...secretNames(now)]
    .filter((name) => !known.has(name))
    .map((name) =>
      finding(
        path,
        "new-secret",
        `${path}: the workflow uses ${name}, which main does not use. Only the user accepts a new secret.`,
      ),
    );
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
    const reasons = [
      ...(changedStep ? [`a step of job ${id} is removed or changed`] : []),
      ...(job["continue-on-error"] !== undefined &&
      job["continue-on-error"] !== false &&
      !same(job["continue-on-error"], old["continue-on-error"])
        ? [`job ${id} changes continue-on-error`]
        : []),
    ];
    return reasons.map((reason) => weakerFinding(path, reason));
  });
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
  const head = readAs((text) => parse(text), now);
  const main =
    was === undefined ? EMPTY_NODE : readAs((text) => parse(text), was);
  if (head === undefined || main === undefined) {
    return [unreadable(path)];
  }
  return [
    ...rightFindings(path, was === undefined ? undefined : main, head),
    ...secretFindings(
      path,
      { text: was ?? "", node: main },
      { text: now, node: head },
    ),
    ...jobWeakenings(path, main, head),
  ];
}
