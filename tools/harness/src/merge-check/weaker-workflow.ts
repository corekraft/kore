import { parse } from "yaml";
import {
  type Finding,
  type Node,
  isNode,
  readAs,
  unreadable,
  weakerFinding,
} from "./weaker-support.js";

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

function jobsOf(node: Node): Map<string, Node> {
  const jobs = isNode(node["jobs"]) ? node["jobs"] : {};
  return new Map(
    Object.entries(jobs).map(([id, job]): [string, Node] => [
      id,
      isNode(job) ? job : {},
    ]),
  );
}

const stepsOf = (job: Node): unknown[] =>
  Array.isArray(job["steps"]) ? job["steps"] : [];

function keepsSteps(was: unknown[], now: unknown[]): boolean {
  return was.every((step, i) => same(step, now[i]));
}

const addsUses = (step: unknown): boolean => isNode(step) && "uses" in step;

function usesFindings(path: string, was: Node, now: Node): Finding[] {
  const before = jobsOf(was);
  return [...jobsOf(now)]
    .filter(([id, job]) =>
      stepsOf(job)
        .slice(stepsOf(before.get(id) ?? {}).length)
        .some(addsUses),
    )
    .map(([id]) =>
      weakerFinding(
        path,
        `job ${id} adds a step with uses:, which can run a pre hook before main's gates`,
      ),
    );
}

function jobWeakenings(path: string, was: Node, now: Node): Finding[] {
  const after = jobsOf(now);
  return [...jobsOf(was)].flatMap(([id, old]) => {
    const job = after.get(id);
    if (job === undefined) {
      return [weakerFinding(path, `job ${id} is removed`)];
    }
    const changedStep = !keepsSteps(stepsOf(old), stepsOf(job));
    const changed = keysOf(old, job).filter(
      (key) =>
        !JOB_KEYS_JUDGED_APART.includes(key) && !same(old[key], job[key]),
    );
    return [
      ...(changedStep
        ? [`a step of job ${id} is removed, changed or reordered`]
        : []),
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
  if (typeof head === "string") {
    return [unreadable(path, "head", head)];
  }
  if (typeof main === "string") {
    return [unreadable(path, "main", main)];
  }
  return [
    ...usesFindings(path, main, head),
    ...(was === undefined
      ? []
      : [
          ...jobWeakenings(path, main, head),
          ...topWeakenings(path, main, head),
        ]),
  ];
}
