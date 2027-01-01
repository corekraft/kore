import { parseDocument, type YAMLError } from "yaml";

export {
  mergeKeyProblems,
  rawTextProblems,
} from "./workflow-permissions-file.js";

const BARE_NAME = "[A-Za-z_][\\w-]*";
const ON_KEY = /^(on|"on"|'on'|true)\s*:(.*)$/;
const READABLE_VALUE = new RegExp(
  `^(${BARE_NAME}|\\[\\s*${BARE_NAME}(\\s*,\\s*${BARE_NAME})*\\s*\\])$`,
);
const TRIGGER_KEY = new RegExp(`^["']?${BARE_NAME}["']?:(\\s|$)`);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function scalarText(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value;
  }
  if (
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint"
  ) {
    return String(value);
  }
  return undefined;
}

export interface ParseFault {
  line: number;
  message: string;
}

export interface ParsedWorkflow {
  workflow: Record<string, unknown>;
  errors: ParseFault[];
  warnings: ParseFault[];
}

export function parseFaultProblems(
  file: string,
  parsed: ParsedWorkflow,
): string[] {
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

function parseFault(error: YAMLError): ParseFault {
  const message = (error.message.split("\n")[0] ?? error.message)
    .replace(/ at line \d+, column \d+:$/, "")
    .replace(/:$/, "");
  return { line: error.linePos?.[0]?.line ?? 1, message };
}

function thrownParseFault(error: unknown): ParseFault {
  const line =
    (error as { linePos?: Array<{ line?: number }> } | null)?.linePos?.[0]
      ?.line ?? 1;
  const message = error instanceof Error ? error.message : String(error);
  return { line, message };
}

export function parseWorkflow(text: string): ParsedWorkflow {
  const document = parseDocument(text, { merge: false });
  const errors = document.errors.map(parseFault);
  const warnings = document.warnings.map(parseFault);
  let parsed: unknown = {};
  try {
    parsed = document.toJS();
  } catch (error) {
    errors.push(thrownParseFault(error));
  }
  return {
    workflow: isObject(parsed) ? parsed : {},
    errors,
    warnings,
  };
}

export const unreadableOn = (file: string, line: string): string =>
  `${file}: on: value cannot be read whole: "${line}"; write the triggers on one line as a flow list of bare names, such as \`on: [workflow_call]\`, or as a block mapping with one trigger per key`;

function flowDepth(text: string): number {
  const unquoted = text.replace(/"[^"]*"|'[^']*'/g, "");
  let depth = 0;
  for (const ch of unquoted) {
    if (ch === "[" || ch === "{") {
      depth += 1;
    } else if (ch === "]" || ch === "}") {
      depth -= 1;
    }
  }
  return depth;
}

function blockProblems(file: string, body: string[]): string[] {
  let level: number | null = null;
  for (const line of body) {
    const indent = line.length - line.trimStart().length;
    const content = line.trim();
    level ??= indent;
    const nested = indent > level;
    const key = indent === level && TRIGGER_KEY.test(content);
    if (flowDepth(content) !== 0 || (!nested && !key)) {
      return [unreadableOn(file, content)];
    }
  }
  return [];
}

export function onSourceLine(text: string): string {
  const lines = text
    .split("\n")
    .map((raw) => raw.replace(/(^|\s)#.*$/, "").trimEnd());
  const start = lines.findIndex((line) => ON_KEY.test(line));
  if (start === -1) {
    return "on";
  }
  const head = ON_KEY.exec(lines[start] ?? "");
  const inline = (head?.[2] ?? "").trim();
  if (inline !== "") {
    return `on: ${inline}`;
  }
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) {
      break;
    }
    if (line.trim() !== "") {
      return line.trim();
    }
  }
  return "on";
}

export function triggers(on: unknown): string[] | null {
  if (isObject(on)) {
    return Object.keys(on);
  }
  if (Array.isArray(on)) {
    const names = on.map(scalarText);
    return names.some((trigger) => trigger === undefined)
      ? null
      : names
          .filter((trigger): trigger is string => trigger !== undefined)
          .map((trigger) => trigger.trim())
          .filter(Boolean);
  }
  const text = scalarText(on);
  if (text === undefined) {
    return null;
  }
  const parts = text.replace(/[[\]]/g, "").split(",");
  return parts.map((part) => part.trim()).filter(Boolean);
}

export function imagesTriggerProblems(
  file: string,
  on: string[] | null,
  raw: unknown,
): string[] {
  if (on === null) {
    return [];
  }
  if (on.length !== 1 || on[0] !== "push") {
    return [
      `${file}: must run only on a push to main, so no pull request, fork or workflow_run can reach its signing job; it runs on ${on.join(", ") || "no trigger"}; keep only \`on:\` with \`push:\` and \`branches: [main]\``,
    ];
  }
  const push = isObject(raw) ? raw["push"] : undefined;
  const branches = isObject(push) ? push["branches"] : undefined;
  const onlyMain =
    Array.isArray(branches) && branches.length === 1 && branches[0] === "main";
  return onlyMain
    ? []
    : [
        `${file}: push must name only main; write \`branches: [main]\` on one line under push`,
      ];
}

const PUSH_KEYS_ALLOWED = ["branches", "paths", "paths-ignore"];
const PUSH_KEY_CALLERS = [
  "images.yml",
  "agent-runtime-images.yml",
  "lanes-images.yml",
];

export function pushKeyProblems(file: string, raw: unknown): string[] {
  const push = isObject(raw) ? raw["push"] : undefined;
  if (!PUSH_KEY_CALLERS.includes(file) || !isObject(push)) {
    return [];
  }
  return Object.keys(push)
    .filter((key) => !PUSH_KEYS_ALLOWED.includes(key))
    .map(
      (key) =>
        `${file}: push has ${key}, which lets a run that is not a push to main reach the signing job; remove the ${key} key, and keep only \`branches: [main]\` under push`,
    );
}

export function onValueProblems(file: string, text: string): string[] {
  const lines = text
    .split("\n")
    .map((raw) => raw.replace(/(^|\s)#.*$/, "").trimEnd());
  const heads = lines.flatMap((line, index) =>
    ON_KEY.test(line) ? [index] : [],
  );
  if (heads.length > 1) {
    return [`${file}: on: appears more than once; keep one on: key`];
  }
  const start = heads[0];
  if (start === undefined) {
    return [];
  }
  const head = ON_KEY.exec(lines[start] ?? "");
  const inline = (head?.[2] ?? "").trim();
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) {
      break;
    }
    if (line.trim() !== "") {
      body.push(line);
    }
  }
  if (inline !== "") {
    if (!READABLE_VALUE.test(inline)) {
      return [unreadableOn(file, `on: ${inline}`)];
    }
    return body.length === 0
      ? []
      : [unreadableOn(file, (body[0] ?? "").trim())];
  }
  return blockProblems(file, body);
}

const APP_IMAGES = {
  file: "app-images.yml",
  job: "sign",
  platformJob: "base",
  trigger: "workflow_call",
} as const;

const WRITER_IMAGE = {
  file: "agent-writer-image.yml",
  job: "build-agent-writer-image",
  trigger: "workflow_dispatch",
} as const;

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

function writerImageSigningProblems(
  name: string,
  signing: string[],
  on: string[] | null,
): string[] {
  if (signing.length === 0) {
    return [];
  }
  if (name !== WRITER_IMAGE.job) {
    return signing.map(
      (scope) =>
        `${WRITER_IMAGE.file}: job ${name} requests ${scope}: write; only the ${WRITER_IMAGE.job} job of ${WRITER_IMAGE.file} may sign or push, so drop it`,
    );
  }
  if (on === null || (on.length === 1 && on[0] === WRITER_IMAGE.trigger)) {
    return [];
  }
  return [
    `${WRITER_IMAGE.file}: job ${name} may sign or push only when ${WRITER_IMAGE.trigger} is the sole trigger, but ${WRITER_IMAGE.file} runs on ${on.join(", ") || "no trigger"}; keep only \`on: ${WRITER_IMAGE.trigger}\``,
  ];
}

export function namedSignerProblems(
  file: string,
  name: string,
  signing: string[],
  on: string[] | null,
): string[] | undefined {
  if (file === APP_IMAGES.file) {
    return appImagesSigningProblems(file, name, signing, on);
  }
  if (file === WRITER_IMAGE.file) {
    return writerImageSigningProblems(name, signing, on);
  }
  return undefined;
}
