import { join } from "node:path";
import { CommandError, type FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./guard-local-flag.js";
import * as cockpit from "./workflow-permissions-cockpit.js";
import { evidenceWorkflowProblems } from "./workflow-evidence-steps.js";
import { evidenceJobProblems } from "./workflow-permissions-evidence.js";
import { issueJobProblems } from "./workflow-permissions-issue.js";
import {
  imagesTriggerProblems,
  namedSignerProblems,
  onSourceLine,
  onValueProblems,
  type ParseFault,
  type ParsedWorkflow,
  parseWorkflow,
  pushKeyProblems,
  scalarText,
  triggers,
  unreadableOn,
} from "./workflow-permissions-on.js";

export { parseWorkflow };

export const UNREADABLE_ON_FLAG = "workflow-permissions-unreadable-on";

const RELEASE = "release.yaml";
const IMAGES_FILE = "images.yml";
const AGENT_RUNTIME_IMAGES_FILE = "agent-runtime-images.yml";
const LANES_IMAGES_FILE = "lanes-images.yml";
const IMAGES_CALLERS = [
  IMAGES_FILE,
  AGENT_RUNTIME_IMAGES_FILE,
  LANES_IMAGES_FILE,
];
const IMAGES_JOB = "images";
const CALLED_APP_IMAGES = "corekraft/kore/.github/workflows/app-images.yml";
const CALLED_AT_SHA =
  /^corekraft\/kore\/\.github\/workflows\/app-images\.yml@[0-9a-f]{40}$/;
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

type Node = { [key: string]: unknown };

const isMap = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function mergeKeyPaths(value: unknown, path: string[] = []): string[][] {
  if (Array.isArray(value)) {
    return value.flatMap((child, index) =>
      mergeKeyPaths(child, [...path, String(index)]),
    );
  }
  if (!isMap(value)) {
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) =>
    key === "<<" ? [[...path, key]] : mergeKeyPaths(child, [...path, key]),
  );
}

function mergeKeyProblems(file: string, workflow: Node): string[] {
  return mergeKeyPaths(workflow).map((path) => {
    if (path[0] === "jobs" && path.length >= 3 && path[1] !== "<<") {
      return `${file}: job ${path[1]} uses the YAML merge key \`<<\`; write the job's keys out in full under the job and drop the merge key`;
    }
    const where = path.slice(0, -1).join(".") || "the top level";
    return `${file}: the YAML merge key \`<<\` appears under ${where}; write the keys out in full under ${where} and drop the merge key`;
  });
}

function parseFaultProblems(file: string, parsed: ParsedWorkflow): string[] {
  const format = (kind: string, faults: ParseFault[]) =>
    faults.map(
      ({ line, message }) =>
        `${file}: line ${line}: workflow YAML ${kind}: ${message}; fix the YAML so the whole workflow reads`,
    );
  return [
    ...format("parse error", parsed.errors),
    ...format("warning", parsed.warnings),
  ];
}

function writeScopes(permissions: unknown): string[] | null {
  if (permissions === undefined || permissions === null) {
    return null;
  }
  if (isMap(permissions)) {
    return Object.entries(permissions)
      .filter(([, level]) => level !== "read" && level !== "none")
      .map(([scope]) => scope);
  }
  if (permissions === "read-all") {
    return [];
  }
  const text = scalarText(permissions);
  return text === undefined ? null : [text];
}

function imagesJobProblems(
  file: string,
  name: string,
  uses: unknown,
  scopes: string[],
): string[] {
  if (name !== IMAGES_JOB) {
    return scopes.map(
      (scope) =>
        `${file}: job ${name} requests ${scope}: write; only the ${IMAGES_JOB} job of ${file} may write, so drop it`,
    );
  }
  const extra = scopes.filter((s) => !SIGNING_SCOPES.includes(s));
  const signs = scopes.some((s) => SIGNING_SCOPES.includes(s));
  const called = typeof uses === "string" && CALLED_AT_SHA.test(uses);
  const got = typeof uses === "string" ? uses : "no reusable workflow";
  return [
    ...(extra.length > 0
      ? [
          `${file}: job ${IMAGES_JOB} requests ${extra.map((s) => `${s}: write`).join(", ")}; it may request only id-token: write and packages: write, so drop the rest`,
        ]
      : []),
    ...(signs && !called
      ? [
          `${file}: job ${IMAGES_JOB} may sign or push only when it calls ${CALLED_APP_IMAGES} pinned by a full 40-hex commit SHA, as \`uses: ${CALLED_APP_IMAGES}@<40-hex commit>\`; it calls ${got}`,
        ]
      : []),
  ];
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
  const named = namedSignerProblems(file, name, signing, on);
  if (named !== undefined) {
    problems.push(...named);
  } else if (IMAGES_CALLERS.includes(file)) {
    problems.push(...imagesJobProblems(file, name, job["uses"], scopes));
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
      `${file}: signing job ${name} must run only for ${signer.runsOn}; add \`if: ${signer.gate}\``,
    );
  }
  if (!isRelease && !IMAGES_CALLERS.includes(file)) {
    for (const scope of scopes.filter((s) => !SIGNING_SCOPES.includes(s))) {
      problems.push(
        `${file}: job ${name} requests ${scope}: write; only ${RELEASE} may write, so drop it`,
      );
    }
  }
  return problems;
}

function jobListProblems(
  file: string,
  jobs: unknown,
  on: string[] | null,
): string[] {
  const map = isMap(jobs) ? jobs : {};
  return Object.entries(map).flatMap(
    ([name, job]) =>
      evidenceJobProblems(file, name, job, on) ??
      cockpit.cockpitJobProblems(file, name, job) ??
      jobProblems(file, name, job, on),
  );
}

function releaseTriggerProblems(file: string, on: string[] | null): string[] {
  if (file !== RELEASE || on === null) {
    return [];
  }
  return on
    .filter((trigger) => PR_TRIGGERS.includes(trigger))
    .map(
      (trigger) =>
        `${file}: must not run on ${trigger}; a pull request could mint a trusted signature, so remove the trigger`,
    );
}

type ParsedFileWorkflow = { refusal: string[] } | { workflow: Node };

function parseFileWorkflow(file: string, text: string): ParsedFileWorkflow {
  const parsed = parseWorkflow(text);
  const faults = parseFaultProblems(file, parsed);
  if (faults.length > 0) {
    return { refusal: faults };
  }
  const workflow = parsed.workflow;
  const duplicateOn = `${file}: on: appears more than once; keep one on: key`;
  if (Object.hasOwn(workflow, "on") && Object.hasOwn(workflow, "true")) {
    return { refusal: [duplicateOn] };
  }
  const mergeProblems = mergeKeyProblems(file, workflow);
  return mergeProblems.length > 0 ? { refusal: mergeProblems } : { workflow };
}

function topPermissionProblems(file: string, workflow: Node): string[] {
  const top = writeScopes(workflow["permissions"]);
  return top === null || top.length > 0
    ? [
        `${file}: top-level permissions must be present and read-only; add \`permissions: {}\` or \`contents: read\``,
      ]
    : [];
}

function onCheck(
  file: string,
  text: string,
  raw: unknown,
  readableOn: boolean,
): { on: string[] | null; problems: string[] } {
  const sourceLine = onSourceLine(text);
  const names = triggers(raw);
  const cockpitProblems = cockpit.cockpitTriggerProblems(file, raw, sourceLine);
  const onProblems = readableOn ? onValueProblems(file, text) : [];
  const unreadable = names === null ? [unreadableOn(file, sourceLine)] : [];
  const primaryOnProblems = onProblems.length > 0 ? onProblems : unreadable;
  const problems = [
    ...primaryOnProblems,
    ...cockpitProblems.filter(
      (problem) => !primaryOnProblems.includes(problem),
    ),
  ];
  return { on: primaryOnProblems.length === 0 ? names : null, problems };
}

function fileProblems(
  file: string,
  text: string,
  readableOn: boolean,
): string[] {
  const parsed = parseFileWorkflow(file, text);
  if ("refusal" in parsed) {
    return parsed.refusal;
  }
  const workflow = parsed.workflow;
  const raw = workflow["on"] ?? workflow["true"];
  const checked = onCheck(file, text, raw, readableOn);
  const problems = [
    ...topPermissionProblems(file, workflow),
    ...(file === "evidence.yml" ? evidenceWorkflowProblems(text) : []),
    ...checked.problems,
    ...jobListProblems(file, workflow["jobs"], checked.on),
  ];
  if (IMAGES_CALLERS.includes(file)) {
    problems.push(
      ...imagesTriggerProblems(file, checked.on, raw),
      ...pushKeyProblems(file, raw),
    );
  }
  problems.push(...releaseTriggerProblems(file, checked.on));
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
