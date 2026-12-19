const BARE_NAME = "[A-Za-z_][\\w-]*";
const ON_KEY = /^(on|"on"|'on'|true)\s*:(.*)$/;
const READABLE_VALUE = new RegExp(
  `^(${BARE_NAME}|\\[\\s*${BARE_NAME}(\\s*,\\s*${BARE_NAME})*\\s*\\])$`,
);
const TRIGGER_KEY = new RegExp(`^["']?${BARE_NAME}["']?:(\\s|$)`);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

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

export function triggers(
  on: string | Record<string, unknown> | undefined,
): string[] {
  if (isObject(on)) {
    return Object.keys(on);
  }
  return String(on ?? "")
    .replace(/[[\]]/g, "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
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
  return branches === "[main]"
    ? []
    : [
        `${file}: push must name only main; write \`branches: [main]\` on one line under push`,
      ];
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
