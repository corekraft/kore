// Whether a pull request's changed path is documentation, and whether a documentation diff alters a plan's or ADR's structure or a flow (ADR 0195, #2405). Pure: profile.ts reads them through changeOf.

/** A documentation path: a Markdown file, outside the agent and skill prompts the harness runs. */
export function isDocPath(path: string): boolean {
  return /\.md$/i.test(path) && !/^(\.claude|skills)\//.test(path);
}

/** Where a plan's or ADR's structure is its headings and steps. */
const STRUCTURE_DIR = /^(infra\/plans|docs\/decisions)\//;
const HEADING = /^\s*#{1,6}\s/;
const STEP = /^\s*[-*+]\s+\[[ xX]\]/;
const CHECKBOX = /\[[ xX]\]/;
/** A flow: a Mermaid fence or diagram keyword, or an arrow, on a changed line. */
const FLOW =
  /```mermaid|\b(flowchart|sequenceDiagram|stateDiagram(-v2)?|classDiagram|erDiagram)\b|\bgraph (TD|TB|LR|RL)\b|-->|->>|==>/;

/**
 * Whether a unified diff of documentation alters a flow (a changed Mermaid or arrow line, in any
 * file), or a plan's or ADR's structure. A step's tick box is not structure: a step whose text
 * changes only its box nets to zero, and so does a heading moved without its text changing.
 */
export function structuralIn(diff: string): boolean {
  let file = "";
  const net = new Map<string, number>();
  for (const line of diff.split("\n")) {
    const header = /^diff --git a\/.+ b\/(.+)$/.exec(line);
    if (header?.[1] !== undefined) {
      file = header[1];
      continue;
    }
    const sign = line[0];
    if ((sign !== "+" && sign !== "-") || /^(\+\+\+|---) /.test(line)) {
      continue;
    }
    const text = line.slice(1);
    if (FLOW.test(text)) {
      return true;
    }
    if (STRUCTURE_DIR.test(file) && (HEADING.test(text) || STEP.test(text))) {
      const key = `${file}\n${text.replace(CHECKBOX, "[ ]").trim()}`;
      net.set(key, (net.get(key) ?? 0) + (sign === "+" ? 1 : -1));
    }
  }
  return [...net.values()].some((count) => count !== 0);
}
