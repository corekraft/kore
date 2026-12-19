import { join } from "node:path";
import { CommandError, type FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./guard-local-flag.js";
import * as cockpit from "./workflow-permissions-cockpit.js";
import { evidenceWorkflowProblems } from "./workflow-evidence-steps.js";
import { evidenceJobProblems } from "./workflow-permissions-evidence.js";
import { issueJobProblems } from "./workflow-permissions-issue.js";
import {
  imagesTriggerProblems,
  onValueProblems,
} from "./workflow-permissions-on.js";

export const UNREADABLE_ON_FLAG = "workflow-permissions-unreadable-on";

const RELEASE = "release.yaml";
const IMAGES_FILE = "images.yml";
const IMAGES_JOB = "images";
const CALLED_APP_IMAGES = "corekraft/kore/.github/workflows/app-images.yml";
const CALLED_AT_SHA = new RegExp(
  `^${CALLED_APP_IMAGES.replace(/[./]/g, "\\$&")}@[0-9a-f]{40}$`,
);
const SIGNING_SCOPES = ["id-token", "packages"];
const TAG_GATE = "github.ref_type == 'tag'";
const MAIN_GATE = "github.ref == 'refs/heads/main'";
const PR_TRIGGERS = ["pull_request", "pull_request_target"];

const SIGNING_JOBS = new Map<string, { gate: string; runsOn: string }>([
  ["release", { gate: TAG_GATE, runsOn: "tags" }],
  ["mirror", { gate: TAG_GATE, runsOn: "tags" }],
  ["charts", { gate: TAG_GATE, runsOn: "tags" }],
  ["charts-main", { gate: MAIN_GATE, runsOn: "main" }],
]);
const SIGNING_JOB_NAMES = [...SIGNING_JOBS.keys()];

const APP_IMAGES = {
  file: "app-images.yml",
  job: "sign",
  platformJob: "base",
  trigger: "workflow_call",
} as const;

type Node = { [key: string]: string | Node };

const isMap = (value: unknown): value is Node =>
  typeof value === "object" && value !== null;

type Frame = { indent: number; node: Node };

function addEntry(stack: Frame[], indent: number, body: string): number | null {
  const match = /^["']?([^:"']+)["']?:\s*(.*)$/.exec(body);
  if (!match) {
    return null;
  }
  const key = match[1] as string;
  while ((stack[stack.length - 1] as Frame).indent >= indent) {
    stack.pop();
  }
  const parent = (stack[stack.length - 1] as Frame).node;
  const value = (match[2] as string).trim();
  if (value === "") {
    const child: Node = {};
    parent[key] = child;
    stack.push({ indent, node: child });
    return null;
  }
  parent[key] = value;
  return /^[|>]/.test(value) ? indent : null;
}

type OpenIf = { indent: number; node: Node };

export function parseWorkflow(text: string): Node {
  const rootNode: Node = {};
  const stack: Frame[] = [{ indent: -1, node: rootNode }];
  let skipAbove: number | null = null;
  let openIf: OpenIf | null = null;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/(^|\s)#.*$/, "");
    const indent = line.length - line.trimStart().length;
    if (line.trim() === "" || (skipAbove !== null && indent > skipAbove)) {
      continue;
    }
    const body = line.trim();
    if (openIf !== null && indent > openIf.indent) {
      const first = openIf.node["if"];
      openIf.node["if"] = `${typeof first === "string" ? first : ""}\n${body}`;
      continue;
    }
    openIf = null;
    skipAbove = null;
    if (body.startsWith("-")) {
      skipAbove = indent - 1;
      continue;
    }
    skipAbove = addEntry(stack, indent, body);
    const top = stack[stack.length - 1];
    if (
      skipAbove === null &&
      top !== undefined &&
      /^["']?if["']?:\s*\S/.test(body)
    ) {
      openIf = { indent, node: top.node };
    }
  }
  return rootNode;
}

function writeScopes(permissions: string | Node | undefined): string[] | null {
  if (permissions === undefined) {
    return null;
  }
  if (isMap(permissions)) {
    return Object.entries(permissions)
      .filter(([, level]) => level === "write")
      .map(([scope]) => scope);
  }
  if (permissions === "read-all") {
    return [];
  }
  if (!permissions.trimStart().startsWith("{")) {
    return [permissions];
  }
  return [...permissions.matchAll(/([\w-]+)\s*:\s*write\b/g)].map(
    (m) => m[1] as string,
  );
}

function triggers(on: string | Node | undefined): string[] {
  if (isMap(on)) {
    return Object.keys(on);
  }
  return String(on ?? "")
    .replace(/[[\]]/g, "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

function appImagesSigningProblems(
  file: string,
  name: string,
  signing: string[],
  on: string[] | null,
): string[] {
  if (signing.length === 0) {
    return [];
  }
  const refused =
    name === APP_IMAGES.platformJob
      ? signing.filter((scope) => scope !== "id-token")
      : signing;
  if (name !== APP_IMAGES.job && refused.length > 0) {
    return refused.map(
      (scope) =>
        `${file}: job ${name} requests ${scope}: write; only the ${APP_IMAGES.job} job of ${file} may sign or push, so drop it`,
    );
  }
  if (on === null) {
    return [];
  }
  if (on.length === 1 && on[0] === APP_IMAGES.trigger) {
    return [];
  }
  return [
    `${file}: job ${name} may sign or push only when ${APP_IMAGES.trigger} is the sole trigger, but ${file} runs on ${on.join(", ") || "no trigger"}; keep only \`on: ${APP_IMAGES.trigger}\``,
  ];
}

function imagesJobProblems(
  name: string,
  uses: unknown,
  scopes: string[],
): string[] {
  if (name !== IMAGES_JOB) {
    return scopes.map(
      (scope) =>
        `${IMAGES_FILE}: job ${name} requests ${scope}: write; only the ${IMAGES_JOB} job of ${IMAGES_FILE} may write, so drop it`,
    );
  }
  const problems: string[] = [];
  const extra = scopes.filter((s) => !SIGNING_SCOPES.includes(s));
  if (extra.length > 0) {
    const asked = extra.map((scope) => `${scope}: write`).join(", ");
    problems.push(
      `${IMAGES_FILE}: job ${IMAGES_JOB} requests ${asked}; it may request only id-token: write and packages: write, so drop the rest`,
    );
  }
  const signs = scopes.some((s) => SIGNING_SCOPES.includes(s));
  if (signs && !(typeof uses === "string" && CALLED_AT_SHA.test(uses))) {
    const got = typeof uses === "string" ? uses : "no reusable workflow";
    problems.push(
      `${IMAGES_FILE}: job ${IMAGES_JOB} may sign or push only when it calls ${CALLED_APP_IMAGES} pinned by a full 40-hex commit SHA, as \`uses: ${CALLED_APP_IMAGES}@<40-hex commit>\`; it calls ${got}`,
    );
  }
  return problems;
}

function jobProblems(
  file: string,
  name: string,
  job: unknown,
  on: string[] | null,
): string[] {
  const issue = issueJobProblems(file, name, job);
  if (issue !== undefined) {
    return issue;
  }
  const scopes = isMap(job) ? writeScopes(job["permissions"]) : null;
  if (scopes === null || !isMap(job)) {
    return [
      `${file}: job ${name} needs explicit permissions; add \`permissions: {}\` or the read scopes it uses`,
    ];
  }
  const isRelease = file === RELEASE;
  const signing = scopes.filter((s) => SIGNING_SCOPES.includes(s));
  const signer = isRelease ? SIGNING_JOBS.get(name) : undefined;
  const problems: string[] = [];
  if (file === APP_IMAGES.file) {
    problems.push(...appImagesSigningProblems(file, name, signing, on));
  } else if (file === IMAGES_FILE) {
    problems.push(...imagesJobProblems(name, job["uses"], scopes));
  } else if (signer === undefined) {
    for (const scope of signing) {
      problems.push(
        `${file}: job ${name} requests ${scope}: write; only the ${SIGNING_JOB_NAMES.slice(0, -1).join(", ")} and ${SIGNING_JOB_NAMES[SIGNING_JOB_NAMES.length - 1]} jobs of ${RELEASE} may sign or push, so drop it`,
      );
    }
  }
  const condition = job["if"];
  if (signer !== undefined && signing.length > 0 && condition !== signer.gate) {
    problems.push(
      typeof condition === "string" && condition.includes("\n")
        ? `${file}: signing job ${name} must run only for ${signer.runsOn}; its if: spans more than one line, and the gate must be one line equal to the exact condition, so write \`if: ${signer.gate}\` on one line`
        : `${file}: signing job ${name} must run only for ${signer.runsOn}; add \`if: ${signer.gate}\``,
    );
  }
  if (!isRelease && file !== IMAGES_FILE) {
    for (const scope of scopes.filter((s) => !SIGNING_SCOPES.includes(s))) {
      problems.push(
        `${file}: job ${name} requests ${scope}: write; only ${RELEASE} may write, so drop it`,
      );
    }
  }
  return problems;
}

function fileProblems(
  file: string,
  text: string,
  readableOn: boolean,
): string[] {
  const workflow = parseWorkflow(text);
  const problems: string[] = [];
  const top = writeScopes(workflow["permissions"]);
  if (top === null || top.length > 0) {
    problems.push(
      `${file}: top-level permissions must be present and read-only; add \`permissions: {}\` or \`contents: read\``,
    );
  }
  if (file === "evidence.yml") {
    problems.push(...evidenceWorkflowProblems(text));
  }
  const onProblems = readableOn ? onValueProblems(file, text) : [];
  problems.push(...onProblems);
  const on =
    onProblems.length === 0
      ? triggers(workflow["on"] ?? workflow["true"])
      : null;
  problems.push(
    ...cockpit.cockpitTriggerProblems(file, workflow["on"] ?? workflow["true"]),
  );
  const jobs = isMap(workflow["jobs"]) ? workflow["jobs"] : {};
  for (const [name, job] of Object.entries(jobs)) {
    problems.push(
      ...(evidenceJobProblems(file, name, job, on) ??
        cockpit.cockpitJobProblems(file, name, job) ??
        jobProblems(file, name, job, on)),
    );
  }
  if (file === IMAGES_FILE) {
    problems.push(
      ...imagesTriggerProblems(file, on, workflow["on"] ?? workflow["true"]),
    );
  }
  if (file === RELEASE && on !== null) {
    for (const trigger of on.filter((t) => PR_TRIGGERS.includes(t))) {
      problems.push(
        `${file}: must not run on ${trigger}; a pull request could mint a trusted signature, so remove the trigger`,
      );
    }
  }
  return problems;
}

export function permissionProblems(
  files: Record<string, string>,
  readableOn = false,
): string[] {
  return Object.entries(files).flatMap(([file, text]) =>
    fileProblems(file, text, readableOn),
  );
}

export async function workflowProblems(
  fs: FileSystem,
  root: string,
): Promise<string[]> {
  const dir = join(root, ".github", "workflows");
  let entries: string[];
  try {
    entries = await fs.readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new CommandError(
        `No workflows directory at ${dir}. Run from the repository, or set CLAUDE_PROJECT_DIR to its root.`,
      );
    }
    throw error;
  }
  const files: Record<string, string> = {};
  for (const entry of entries.filter((f) => /\.ya?ml$/.test(f)).sort()) {
    files[entry] = await fs.readFile(join(dir, entry));
  }
  const readableOn = await localFlagOn(fs, root, UNREADABLE_ON_FLAG);
  return permissionProblems(files, readableOn);
}
