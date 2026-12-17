export const RUN_LINES = 60;

export const FULL_OUTPUT_LIMIT = 20_000;

const backtickRuns = (text: string): number[] =>
  (text.match(/`+/g) ?? []).map((run) => run.length);

export function inlineCode(text: string): string {
  const runs = backtickRuns(text);
  const longest = Math.max(0, ...runs);
  if (longest === 0) {
    return `\`${text}\``;
  }
  const fence = "`".repeat(longest + 1);
  return `${fence} ${text} ${fence}`;
}

export function fenced(text: string): string {
  return fencedAs("text", text);
}

function fencedAs(info: string, text: string): string {
  const longest = Math.max(0, ...backtickRuns(text));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}${info}\n${text}\n${fence}`;
}

function insideOfMermaidFence(text: string): string | undefined {
  const match = /^(`{3,})mermaid[ \t]*\n([\s\S]*)\n(`{3,})[ \t]*$/.exec(text);
  if (match === null) {
    return undefined;
  }
  const open = match[1] ?? "";
  const inside = match[2] ?? "";
  const close = match[3] ?? "";
  if (close.length < open.length) {
    return undefined;
  }
  const closesEarly = inside.split("\n").some((line) => {
    const run = /^ {0,3}(`{3,})[ \t]*$/.exec(line);
    return run !== null && (run[1] ?? "").length >= open.length;
  });
  return closesEarly ? undefined : inside;
}

export function mermaid(text: string): string {
  const body = text.replace(/\n$/, "");
  return fencedAs("mermaid", insideOfMermaidFence(body) ?? body);
}

const ESCAPE = String.fromCharCode(27);

const COLOR_CODE = /^\[[0-9;]*m/;

const CARET_COLOR_CODE = /\^\[\[[0-9;]*m/g;

const withoutColorCode = (part: string): string =>
  COLOR_CODE.test(part) ? part.replace(COLOR_CODE, "") : `${ESCAPE}${part}`;

const withoutEscapeColors = (output: string): string => {
  const [first = "", ...rest] = output.split(ESCAPE);
  return [first, ...rest.map(withoutColorCode)].join("");
};

function cutLine(line: string, width: number): string {
  const chars = Array.from(line);
  if (chars.length <= width) {
    return line;
  }
  const kept = chars.slice(0, width).join("");
  return `${kept} [cut ${chars.length - width} characters]`;
}

function plainText(output: string, lineWidth: number | undefined): string {
  const text = withoutEscapeColors(output)
    .replaceAll(CARET_COLOR_CODE, "")
    .replace(/\n$/, "");
  if (lineWidth === undefined) {
    return text;
  }
  return text
    .split("\n")
    .map((line) => cutLine(line, lineWidth))
    .join("\n");
}

function renderText(text: string): string {
  if (text === "") {
    return "(no output)";
  }
  const lines = text.split("\n");
  if (lines.length <= RUN_LINES) {
    return fenced(text);
  }
  const shown = fenced(lines.slice(-RUN_LINES).join("\n"));
  const count = lines.length;
  if (text.length > FULL_OUTPUT_LIMIT) {
    return `Showing the last ${RUN_LINES} of ${count} lines. The full output is over ${FULL_OUTPUT_LIMIT} characters, so only these lines are shown.\n\n${shown}`;
  }
  return `Showing the last ${RUN_LINES} of ${count} lines.\n\n${shown}\n\n<details>\n<summary>Full output, ${count} lines</summary>\n\n${fenced(text)}\n\n</details>`;
}

export function renderOutput(output: string, lineWidth?: number): string {
  return renderText(plainText(output, lineWidth));
}
