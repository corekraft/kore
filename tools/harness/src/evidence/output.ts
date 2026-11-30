/** The last lines of a run's output that a pull request body shows. */
export const RUN_LINES = 60;

/** The longest output a collapsed block holds; longer output shows only its last lines. */
export const FULL_OUTPUT_LIMIT = 20_000;

const backtickRuns = (text: string): number[] =>
  (text.match(/`+/g) ?? []).map((run) => run.length);

/** Quotes text as inline Markdown code, with a delimiter longer than any backtick run it holds. */
export function inlineCode(text: string): string {
  const runs = backtickRuns(text);
  const longest = Math.max(0, ...runs);
  if (longest === 0) {
    return `\`${text}\``;
  }
  const fence = "`".repeat(longest + 1);
  return `${fence} ${text} ${fence}`;
}

/** Text in a fenced block that no backtick run inside can close early. */
export function fenced(text: string): string {
  return fencedAs("text", text);
}

/** A fenced block with the given info string, which no backtick run inside can close early. */
function fencedAs(info: string, text: string): string {
  const longest = Math.max(0, ...backtickRuns(text));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}${info}\n${text}\n${fence}`;
}

/**
 * The inside of a text that is one fenced `mermaid` block, or undefined for any other text. A closing
 * fence shorter than the opening one, or a line inside that would close the block early, makes it
 * more than one block, so the text is not unwrapped.
 */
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

/**
 * A writer's Mermaid diagram in one mermaid fence. A diagram the writer already fenced as mermaid is
 * written once, its inside only; any other text is fenced as it was given, its text never parsed.
 */
export function mermaid(text: string): string {
  const body = text.replace(/\n$/, "");
  return fencedAs("mermaid", insideOfMermaidFence(body) ?? body);
}

/**
 * One run's output for a pull request body: all of it when it is short; past RUN_LINES, its
 * last RUN_LINES lines, with the full output in a collapsed block when it fits.
 */
export function renderOutput(output: string): string {
  const text = output.replace(/\n$/, "");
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
