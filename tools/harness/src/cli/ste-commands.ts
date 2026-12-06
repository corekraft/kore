import { resolve } from "node:path";
import type { Command, CommandContext, CommandHelp } from "../runtime/index.js";
import { checkSte, type SteFinding } from "../ste/index.js";

const FOUND = 1;
const USAGE = 2;

function refuse({ json, deps }: CommandContext, message: string): number {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return USAGE;
}

export function steReport(source: string, findings: SteFinding[]): string {
  if (findings.length === 0) {
    return `${source} passes ASD-STE100.\n`;
  }
  const lines = findings.map(
    (found) =>
      `${source}:${found.line}: ${found.rule}: ${found.message}\n    ${found.excerpt}\n`,
  );
  const noun = findings.length === 1 ? "finding" : "findings";
  return `${lines.join("")}${findings.length} ASD-STE100 ${noun} in ${source}. Rewrite each one in Simplified Technical English, then run the check again.\n`;
}

const checkHelp: CommandHelp = {
  purpose:
    "Checks a spec, a plan or a brief against the ASD-STE100 Simplified Technical English rules that a tool can measure: a procedural sentence (a numbered step) has at most 20 words, a descriptive sentence at most 25, a paragraph at most 6 sentences, the voice is active, and common unapproved words are replaced with their approved alternatives. It skips front matter, headings, tables, code blocks and inline code, and it counts an inline code span as one word. It does not hold the full ASD-STE100 dictionary, so a pass is necessary, not sufficient: the writer still applies the rest of the standard.",
  when: "Before you issue a spec, a plan or a brief: run it on the text, fix each finding, and run it again until it passes (AGENTS.md, ADR 0225).",
  whenNot:
    "On code, configuration, ADR history or a quoted source: the rule covers the prose you issue, not text you quote.",
  flags: {},
  operand:
    "The Markdown file to check, relative to the working directory; without it, the text on stdin.",
  examples: [
    {
      command: "harness ste check infra/plans/20-example.md",
      shows:
        "each finding as file:line: rule: message, with the sentence it found, or that the file passes",
    },
    {
      command: "harness ste check --json < brief.md",
      shows: "the source and its findings as one JSON object",
    },
  ],
  exits: [
    { code: 0, meaning: "the text passes every rule the tool measures" },
    {
      code: 1,
      meaning: "the text has one or more findings; each is listed with its fix",
    },
    {
      code: 2,
      meaning: "a usage error: the file does not exist or the text is empty",
    },
  ],
  effects: { kind: "read-only", detail: "reads the file or stdin only" },
  seeAlso: ["decision post"],
};

const check: Command = {
  summary:
    "check a spec, a plan or a brief against the measurable ASD-STE100 Simplified Technical English rules",
  operand: "file",
  help: checkHelp,
  async run(context) {
    const { deps, operand, json } = context;
    let source = "stdin";
    let text: string;
    if (operand === undefined) {
      text = await deps.stdin();
    } else {
      const path = resolve(deps.cwd, operand);
      if (!(await deps.fs.exists(path)) || (await deps.fs.isDirectory(path))) {
        return refuse(
          context,
          `${path} is not a file. Name the Markdown file to check, or pipe the text on stdin.`,
        );
      }
      source = operand;
      text = await deps.fs.readFile(path);
    }
    if (text.trim() === "") {
      return refuse(
        context,
        `${source} has no text to check. Name a file with the spec, plan or brief, or pipe it on stdin.`,
      );
    }
    const findings = checkSte(text);
    deps.stdout(
      json
        ? `${JSON.stringify({ source, findings })}\n`
        : steReport(source, findings),
    );
    return findings.length === 0 ? 0 : FOUND;
  },
};

export const steCommands: Record<string, Command> = { check };
