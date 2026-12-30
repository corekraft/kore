import { environments, readOverlay } from "../flag/index.js";
import { JudgeError } from "../judge/index.js";
import type { CliDeps, FileSystem, Runner } from "../runtime/index.js";
import { openablePattern } from "./pr-from-result-open.js";
import { patternOfBody } from "./pr-open-ticket.js";
import { ticketOf } from "./pr-from-result-git.js";
import { checkedBy, listedBy, refusedEntry } from "./pr-from-result-rule.js";
import { said } from "./pr-from-result-text.js";

export const TICKET_TAKE_FLAG = "pr-from-result-ticket-gate";

const ENVIRONMENT = "local";
const TICKET = /^#([1-9]\d{0,8})$/;
const SAFETY_PATTERN_LINE = /^[ \t]*Safety pattern:/i;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;

export async function ticketTakeOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[TICKET_TAKE_FLAG] === true;
}

export async function ticketTakeGate(
  deps: Pick<CliDeps, "fs" | "runner" | "root">,
  role: string,
  idea: string | undefined,
): Promise<string | undefined> {
  const ticket = ticketNumberOf(role, idea);
  if (ticket === undefined) {
    return undefined;
  }
  const root = await deps.root();
  if (!(await ticketTakeOn(deps.fs, root))) {
    return undefined;
  }
  return await readTicketTakeRefusal(deps.runner, root, ticket);
}

function ticketNumberOf(
  role: string,
  idea: string | undefined,
): number | undefined {
  if (role !== "writer" || idea === undefined) {
    return undefined;
  }
  const match = TICKET.exec(idea);
  return match === null ? undefined : Number(match[1]);
}

export async function readTicketTakeRefusal(
  runner: Pick<Runner, "run">,
  root: string,
  ticket: number,
): Promise<string | undefined> {
  const view = await runner.run(
    "gh",
    ["repo", "view", "--json", "nameWithOwner"],
    { cwd: root },
  );
  if (view.code !== 0) {
    return `Ticket #${ticket} cannot be checked before the session starts: gh repo view failed with ${said(view.stderr)}. Check \`gh auth status\` and run it inside the repository, then rerun.`;
  }
  const repo = repoNameOf(view.stdout);
  if (repo === undefined) {
    return `Ticket #${ticket} cannot be checked before the session starts: gh repo view printed no nameWithOwner. Check \`gh auth status\` and run it inside the repository, then rerun.`;
  }
  let body: string;
  try {
    body = (await ticketOf(runner, root, repo, ticket)).body;
  } catch (error) {
    if (!(error instanceof JudgeError)) {
      throw error;
    }
    return `Ticket #${ticket} cannot be checked before the session starts: ${error.message}`;
  }
  return ticketTakeRefusal(ticket, body);
}

function repoNameOf(stdout: string): string | undefined {
  try {
    const value = JSON.parse(stdout) as { nameWithOwner?: unknown };
    return typeof value.nameWithOwner === "string" && value.nameWithOwner !== ""
      ? value.nameWithOwner
      : undefined;
  } catch {
    return undefined;
  }
}

export function ticketTakeRefusal(
  ticket: number,
  body: string,
): string | undefined {
  const files = filesRefusal(body);
  if (files !== undefined) {
    return gateRefusal(ticket, files.message, files.line);
  }
  return patternRefusal(ticket, body);
}

interface RefusedLine {
  readonly number: number;
  readonly text: string;
}

function filesRefusal(
  body: string,
): { message: string; line?: RefusedLine } | undefined {
  const entries = listedBy(body);
  if (entries.length === 0) {
    return {
      message:
        "The section Files of the ticket names no path, so nothing was unpacked; name each changed file in the section Files on GitHub, then rerun.",
    };
  }
  const entry = refusedEntry(entries);
  if (entry === undefined) {
    return undefined;
  }
  try {
    checkedBy(body);
    return undefined;
  } catch (error) {
    if (!(error instanceof JudgeError)) {
      throw error;
    }
    const line = filesLineOf(body, entry);
    return { message: error.message, ...(line === undefined ? {} : { line }) };
  }
}

function patternRefusal(ticket: number, body: string): string | undefined {
  let pattern: string | undefined;
  try {
    pattern = patternOfBody(
      body,
      "fix the line in the ticket on GitHub and rerun",
    );
  } catch (error) {
    if (!(error instanceof JudgeError)) {
      throw error;
    }
    return gateRefusal(ticket, error.message, safetyPatternLineOf(body));
  }
  if (pattern === undefined) {
    return `Ticket #${ticket} cannot be taken by \`harness pr from-result\`: the ticket has no \`Safety pattern:\` line. Add the line to the ticket on GitHub, then rerun.`;
  }
  try {
    openablePattern(pattern);
    return undefined;
  } catch (error) {
    if (!(error instanceof JudgeError)) {
      throw error;
    }
    return gateRefusal(ticket, error.message, safetyPatternLineOf(body));
  }
}

function gateRefusal(
  ticket: number,
  reason: string,
  line: RefusedLine | undefined,
): string {
  const at = line === undefined ? "" : ` Line ${line.number}: ${line.text}.`;
  return `Ticket #${ticket} cannot be taken by \`harness pr from-result\`: ${reason}${at}`;
}

function filesLineOf(body: string, entry: string): RefusedLine | undefined {
  const lines = body.split(/\r?\n|\r/u);
  const start = lines.findIndex((line) => line.trim() === "## Files");
  if (start < 0) {
    return undefined;
  }
  for (let index = start + 1; index < lines.length; index += 1) {
    const raw = lines[index] ?? "";
    if (raw.startsWith("#")) {
      return undefined;
    }
    const text = raw.trim();
    if (!text.startsWith("- ")) {
      continue;
    }
    if (unquoted(text.slice(2).trim()) === entry) {
      return { number: index + 1, text };
    }
  }
  return undefined;
}

function unquoted(text: string): string {
  return text.length >= 2 && text.startsWith("`") && text.endsWith("`")
    ? text.slice(1, -1)
    : text;
}

function safetyPatternLineOf(body: string): RefusedLine | undefined {
  const masked = body.replace(HTML_COMMENT, (comment) =>
    comment.replace(/[^\r\n]/gu, " "),
  );
  const raw = body.split(/\r?\n|\r/u);
  const lines = masked.split(/\r?\n|\r/u);
  const index = lines.findIndex((line) => SAFETY_PATTERN_LINE.test(line));
  return index < 0
    ? undefined
    : { number: index + 1, text: (raw[index] ?? "").trim() };
}
