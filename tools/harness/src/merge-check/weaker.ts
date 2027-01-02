import { parse } from "yaml";
import { weakenings } from "../ruleset/index.js";

export type Side = "main" | "head";

export interface WeakerPorts {
  paths(): Promise<string[]>;
  read(side: Side, path: string): Promise<string | undefined>;
}

export type FindingKind =
  "weaker-rule" | "new-right" | "new-secret" | "unreadable";

export interface Finding {
  path: string;
  kind: FindingKind;
  reason: string;
}

export interface WeakerReport {
  verdict: "passes" | "waits";
  checked: string[];
  findings: Finding[];
}

type Node = Record<string, unknown>;
type Level = "none" | "read" | "write";
type Grants = Map<string, Level>;

interface Doc {
  text: string;
  node: Node;
}

const WORKFLOW = /^\.github\/workflows\/[^/]+\.ya?ml$/;
const RULESET = /^\.github\/rulesets\/[^/]+\.json$/;
const SECRET_REFERENCE = /\bsecrets\.([A-Za-z_][A-Za-z0-9_]*)/g;
const RANK: Record<Level, number> = { none: 0, read: 1, write: 2 };
const EMPTY: Doc = { text: "", node: {} };

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const readAs = (
  read: (text: string) => unknown,
  text: string,
): Node | undefined => {
  try {
    const value = read(text);
    return isNode(value) ? value : undefined;
  } catch {
    return undefined;
  }
};

const asLevel = (value: unknown): Level =>
  value === "none" || value === "read" ? value : "write";

function grantsOf(block: unknown): Grants {
  if (block === undefined || block === null) {
    return new Map<string, Level>();
  }
  if (typeof block === "string") {
    return new Map<string, Level>([
      ["*", block === "read-all" ? "read" : "write"],
    ]);
  }
  if (!isNode(block)) {
    return new Map<string, Level>([["*", "write"]]);
  }
  return new Map<string, Level>(
    Object.entries(block).map(([scope, value]): [string, Level] => [
      scope,
      asLevel(value),
    ]),
  );
}

const levelOf = (grants: Grants, scope: string): Level =>
  grants.get(scope) ?? grants.get("*") ?? "none";

const finding = (path: string, kind: FindingKind, reason: string): Finding => ({
  path,
  kind,
  reason,
});

const weakerFinding = (path: string, detail: string): Finding =>
  finding(
    path,
    "weaker-rule",
    `${path}: ${detail}. Only the user accepts a weaker rule.`,
  );

const unreadable = (path: string): Finding =>
  finding(
    path,
    "unreadable",
    `${path} does not parse to an object. Fix the file so it parses as YAML or JSON, then rerun.`,
  );

function rightFindings(
  path: string,
  where: string,
  was: Grants,
  now: Grants,
): Finding[] {
  return [...new Set([...was.keys(), ...now.keys()])].flatMap((scope) => {
    const from = levelOf(was, scope);
    const to = levelOf(now, scope);
    if (RANK[to] <= RANK[from]) {
      return [];
    }
    const label =
      scope === "*" ? "the rights of all scopes" : `the ${scope} right`;
    return [
      finding(
        path,
        "new-right",
        `${path}: ${where} raises ${label} from ${from} to ${to}. Only the user accepts a new right.`,
      ),
    ];
  });
}

function jobsOf(node: Node): Map<string, Node> {
  const jobs = isNode(node["jobs"]) ? node["jobs"] : {};
  return new Map(
    Object.entries(jobs).map(([id, job]): [string, Node] => [
      id,
      isNode(job) ? job : {},
    ]),
  );
}

function rightFindingsOfWorkflow(
  path: string,
  was: Node,
  now: Node,
): Finding[] {
  const wasJobs = jobsOf(was);
  const top = rightFindings(
    path,
    "the workflow",
    grantsOf(was["permissions"]),
    grantsOf(now["permissions"]),
  );
  const perJob = [...jobsOf(now)].flatMap(([id, job]) => {
    if (job["permissions"] === undefined) {
      return [];
    }
    const old = wasJobs.get(id);
    return rightFindings(
      path,
      `job ${id}`,
      grantsOf(old?.["permissions"] ?? was["permissions"]),
      grantsOf(job["permissions"]),
    );
  });
  return [...top, ...perJob];
}

function secretNames(doc: Doc): Set<string> {
  const names = new Set(
    [...doc.text.matchAll(SECRET_REFERENCE)].map(
      (match) => `secrets.${match[1]}`,
    ),
  );
  for (const job of jobsOf(doc.node).values()) {
    if (job["secrets"] === "inherit") {
      names.add("secrets: inherit");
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

function jobFindings(path: string, was: Node, now: Node): Finding[] {
  const before = jobsOf(was);
  const after = jobsOf(now);
  const removed = [...before.keys()]
    .filter((id) => !after.has(id))
    .map((id) => weakerFinding(path, `job ${id} is removed`));
  const softened = [...after]
    .filter(
      ([id, job]) =>
        before.has(id) &&
        job["continue-on-error"] === true &&
        before.get(id)?.["continue-on-error"] !== true,
    )
    .map(([id]) =>
      weakerFinding(
        path,
        `job ${id} sets continue-on-error to true, so its failure no longer fails the check`,
      ),
    );
  return [...removed, ...softened];
}

const parseYaml = (text: string): unknown => parse(text);
const parseJson = (text: string): unknown => JSON.parse(text);

function judgeWorkflow(
  path: string,
  was: string | undefined,
  now: string | undefined,
): Finding[] {
  if (now === undefined) {
    return was === undefined
      ? []
      : [weakerFinding(path, "the workflow file is removed")];
  }
  const headNode = readAs(parseYaml, now);
  if (headNode === undefined) {
    return [unreadable(path)];
  }
  const main: Doc =
    was === undefined
      ? EMPTY
      : { text: was, node: readAs(parseYaml, was) ?? {} };
  const head: Doc = { text: now, node: headNode };
  return [
    ...rightFindingsOfWorkflow(path, main.node, head.node),
    ...secretFindings(path, main, head),
    ...jobFindings(path, main.node, head.node),
  ];
}

function judgeRuleset(
  path: string,
  was: string | undefined,
  now: string | undefined,
): Finding[] {
  if (now === undefined) {
    return was === undefined
      ? []
      : [weakerFinding(path, "the ruleset file is removed")];
  }
  const head = readAs(parseJson, now);
  if (head === undefined) {
    return [unreadable(path)];
  }
  const main = (was === undefined ? undefined : readAs(parseJson, was)) ?? {};
  const result = weakenings(main, head);
  return [
    ...result.removed.map((type) =>
      weakerFinding(path, `the rule ${type} is removed`),
    ),
    ...result.weaker.map((detail) => weakerFinding(path, detail)),
  ];
}

export class WeakerCheck {
  constructor(private readonly ports: WeakerPorts) {}

  async run(): Promise<WeakerReport> {
    const checked = (await this.ports.paths())
      .filter((path) => WORKFLOW.test(path) || RULESET.test(path))
      .sort();
    const findings = (
      await Promise.all(checked.map((path) => this.judge(path)))
    ).flat();
    return {
      verdict: findings.length === 0 ? "passes" : "waits",
      checked,
      findings,
    };
  }

  private async judge(path: string): Promise<Finding[]> {
    const was = await this.ports.read("main", path);
    const now = await this.ports.read("head", path);
    return WORKFLOW.test(path)
      ? judgeWorkflow(path, was, now)
      : judgeRuleset(path, was, now);
  }
}
