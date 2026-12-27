import { parseDocument, type YamlNode } from "../proof/index.js";
import type { Runner } from "../runtime/index.js";
import type { Got } from "./run-measure-support.js";

const WORKFLOWS = ".github/workflows/";
const DEFAULT_TYPES = ["opened", "synchronize", "reopened"];

export interface WorkflowFile {
  name: string;
  text: string;
}

export interface PullRequestTrigger {
  types: string[];
  paths: boolean;
}

export interface JobRead {
  name: string;
  gated: boolean;
}

export interface WorkflowRead {
  name: string;
  pullRequest: PullRequestTrigger | null;
  jobs: JobRead[];
  cancelInProgress: string[];
}

export interface CutReport {
  withoutCancel: string[];
  unfiltered: { workflow: string; ungated: string[]; gated: string[] }[];
  pathFiltered: string[];
  pullRequestTypes: Record<string, string[]>;
}

const entry = (
  node: YamlNode | undefined,
  key: string,
): YamlNode | undefined =>
  node?.kind === "map"
    ? node.entries.find((item) => item.key === key)?.value
    : undefined;

const scalarOf = (node: YamlNode | undefined): string | undefined =>
  node?.kind === "scalar" ? node.raw.replace(/^["']|["']$/g, "") : undefined;

const listOf = (node: YamlNode | undefined): string[] | undefined => {
  if (node?.kind === "seq") {
    return node.items.flatMap((item) => scalarOf(item) ?? []);
  }
  const single = scalarOf(node);
  return single === undefined ? undefined : [single];
};

function pullRequestOf(on: YamlNode | undefined): PullRequestTrigger | null {
  if (on?.kind === "scalar") {
    return on.raw === "pull_request"
      ? { types: DEFAULT_TYPES, paths: false }
      : null;
  }
  if (on?.kind === "seq") {
    return listOf(on)?.includes("pull_request")
      ? { types: DEFAULT_TYPES, paths: false }
      : null;
  }
  const trigger = entry(on, "pull_request");
  if (trigger === undefined) {
    return null;
  }
  return {
    types: listOf(entry(trigger, "types")) ?? DEFAULT_TYPES,
    paths:
      entry(trigger, "paths") !== undefined ||
      entry(trigger, "paths-ignore") !== undefined,
  };
}

function cancelOf(node: YamlNode | undefined): string[] {
  const value = scalarOf(
    entry(entry(node, "concurrency"), "cancel-in-progress"),
  );
  return value === undefined ? [] : [value];
}

function gatedOn(job: YamlNode | undefined): boolean {
  const needs = listOf(entry(job, "needs")) ?? [];
  const condition = scalarOf(entry(job, "if")) ?? "";
  return needs.includes("changes") && condition.includes("needs.changes");
}

function readOne(name: string, root: YamlNode): WorkflowRead {
  const jobs = entry(root, "jobs");
  const names = jobs?.kind === "map" ? jobs.entries : [];
  return {
    name,
    pullRequest: pullRequestOf(entry(root, "on")),
    jobs: names.map((job) => ({ name: job.key, gated: gatedOn(job.value) })),
    cancelInProgress: [
      ...cancelOf(root),
      ...names.flatMap((job) => cancelOf(job.value)),
    ],
  };
}

export function readWorkflows(files: WorkflowFile[]): Got<WorkflowRead[]> {
  const reads: WorkflowRead[] = [];
  for (const file of files) {
    try {
      reads.push(readOne(file.name, parseDocument(file.text)));
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        message: `Cannot read workflow file ${file.name} as YAML: ${why}. Fix its syntax on origin/main, then rerun the read.`,
      };
    }
  }
  return {
    ok: true,
    value: reads.sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export function reportCuts(reads: WorkflowRead[]): CutReport {
  const triggered = reads.flatMap((read) =>
    read.pullRequest === null ? [] : [{ read, trigger: read.pullRequest }],
  );
  return {
    withoutCancel: triggered
      .filter(({ read }) => !read.cancelInProgress.includes("true"))
      .map(({ read }) => read.name),
    unfiltered: triggered
      .filter(({ trigger }) => !trigger.paths)
      .map(({ read }) => ({
        workflow: read.name,
        ungated: read.jobs.filter((job) => !job.gated).map((job) => job.name),
        gated: read.jobs.filter((job) => job.gated).map((job) => job.name),
      })),
    pathFiltered: triggered
      .filter(({ trigger }) => trigger.paths)
      .map(({ read }) => read.name),
    pullRequestTypes: Object.fromEntries(
      triggered.map(({ read, trigger }) => [read.name, trigger.types]),
    ),
  };
}

async function git(
  runner: Runner,
  what: string,
  args: string[],
): Promise<Got<string>> {
  const found = await runner.run("git", args);
  if (found.code !== 0) {
    return {
      ok: false,
      message: `Cannot ${what}: ${found.stderr.trim() || `exit code ${found.code}`}. Run \`git fetch origin main\`, then rerun the read.`,
    };
  }
  return { ok: true, value: found.stdout };
}

export async function readWorkflowsAt(
  runner: Runner,
  ref: string,
): Promise<Got<WorkflowFile[]>> {
  const listed = await git(runner, `list the workflow files of ${ref}`, [
    "ls-tree",
    "--name-only",
    ref,
    "--",
    WORKFLOWS,
  ]);
  if (!listed.ok) {
    return listed;
  }
  const paths = listed.value
    .split("\n")
    .filter((path) => /\.ya?ml$/.test(path));
  const files: WorkflowFile[] = [];
  for (const path of paths) {
    const shown = await git(runner, `read ${path} at ${ref}`, [
      "show",
      `${ref}:${path}`,
    ]);
    if (!shown.ok) {
      return shown;
    }
    files.push({ name: path.slice(WORKFLOWS.length), text: shown.value });
  }
  return { ok: true, value: files };
}
