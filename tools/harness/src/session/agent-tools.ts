import { parseDefinition } from "./agent-definition.js";

export interface UndeclaredTool {
  tool: string;
  line: number;
}

const DISTINCT = [
  "Monitor",
  "ToolSearch",
  "TaskStop",
  "Skill",
  "WebFetch",
  "WebSearch",
  "NotebookEdit",
  "SendMessage",
  "TodoWrite",
];

const COMMON = ["Agent", "Bash", "Edit", "Glob", "Grep", "Read", "Write"];

const FRONTMATTER = /^---\n[\s\S]*?\n---/;

export function describeUndeclared(
  path: string,
  { tool, line }: UndeclaredTool,
): string {
  return `${path}:${line} names ${tool}, which its tools line does not give. Remove the mention, or add ${tool} to the tools line if this role should have it.`;
}

export function undeclaredTools(markdown: string): UndeclaredTool[] {
  const { tools } = parseDefinition(markdown);
  if (tools === undefined) {
    return [];
  }
  const bodyStart = FRONTMATTER.exec(markdown)?.[0].length ?? 0;
  const body = markdown.slice(bodyStart);
  const found = new Map<string, number>();
  const note = (
    name: string | undefined,
    at: number | undefined,
    known: string[],
  ) => {
    if (name === undefined || at === undefined || !known.includes(name)) {
      return;
    }
    const earliest = bodyStart + at;
    found.set(name, Math.min(found.get(name) ?? earliest, earliest));
  };
  for (const word of body.matchAll(/[A-Za-z]+/g)) {
    note(word[0], word.index, DISTINCT);
  }
  for (const quoted of body.matchAll(/`([A-Za-z]+)`/g)) {
    note(quoted[1], quoted.index, [...DISTINCT, ...COMMON]);
  }
  for (const called of body.matchAll(/([A-Za-z]+)\s+tool\b/g)) {
    note(called[1], called.index, [...DISTINCT, ...COMMON]);
  }
  return [...found]
    .filter(([name]) => !tools.includes(name))
    .sort((a, b) => a[1] - b[1])
    .map(([tool, offset]) => ({
      tool,
      line: markdown.slice(0, offset).split("\n").length,
    }));
}
