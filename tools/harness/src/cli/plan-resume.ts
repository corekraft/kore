// `plan resume write|read --issue <n>`: writes the one Resume comment of an issue from the state on stdin, or reads it back and
// reports whether main has moved on from the commit it was checked against (plan 18, #2231). The plan's resume functions do the
// work through the gh ports; this command checks the operand and the issue, maps each refusal to a command error, and prints.
// Work prepared ahead opens no pull request and records no ledger event.

import { IdeaError, numberedIssue } from "../idea/index.js";
import {
  ResumeError,
  readResume,
  spawnEnvError,
  writeResume,
  type ReadResume,
  type ResumeWritten,
} from "../plan/index.js";
import {
  CommandError,
  type Command,
  type CommandContext,
} from "../runtime/index.js";
import type { Sender } from "../sender/index.js";
import { resumePortsOf } from "./plan-resume-gh.js";
import { resumeHelp } from "./plan-resume-help.js";

const USAGE = "`harness plan resume write --issue <n>`";

/** Runs one plan step and turns its refusal into a command error, so the message reaches the user as it is. */
async function refused<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ResumeError) {
      throw new CommandError(error.message);
    }
    throw error;
  }
}

/** The issue's number and repository from its number or link, or the resolver's refusal as a command error. */
async function issueOf(context: CommandContext, text: string) {
  const { deps } = context;
  try {
    return await numberedIssue(deps.runner, await deps.root(), text);
  } catch (error) {
    if (error instanceof IdeaError) {
      throw new CommandError(error.message);
    }
    throw error;
  }
}

/** Who wrote a Resume comment, as a short phrase; the main session when its sender line names no session. */
function writtenBy(sender: Sender): string {
  const who =
    sender.session === undefined
      ? "the main session"
      : `${sender.session.role} ${sender.session.name}`;
  return `${who} (${sender.command})`;
}

/** The read's text: the check's verdict, who wrote the state, and the state itself. */
function readText(issue: string, found: ReadResume | undefined): string {
  if (found === undefined) {
    return `No Resume comment on #${issue}, so there is no resume state to read.\n`;
  }
  const { resume, main, recheck } = found;
  const verdict = recheck
    ? `Re-check needed: Resume on #${issue} was checked against main ${resume.checkedAgainst}, but main is now ${main}. Re-check the state against main before acting on it.\n`
    : `Resume on #${issue} is current: it was checked against main ${main}, which is where main is now.\n`;
  const author =
    resume.sender === undefined
      ? ""
      : `Written by ${writtenBy(resume.sender)}.\n`;
  return `${verdict}${author}\n${resume.state}\n`;
}

/** The write's text: where the comment went, and the main commit the state was checked against. */
function writeText(issue: string, written: ResumeWritten): string {
  return `Wrote the Resume comment on #${issue} (${written.action}): ${written.url}. It is checked against main ${written.main}.\n`;
}

/** The read as one JSON object: the found flag, the check and the state, with the sender when the comment names one. */
function readJson(issue: number, found: ReadResume | undefined): string {
  if (found === undefined) {
    return `${JSON.stringify({ issue, found: false })}\n`;
  }
  const { resume, main, recheck } = found;
  return `${JSON.stringify({
    issue,
    found: true,
    ...(resume.sender === undefined ? {} : { sender: resume.sender }),
    checkedAgainst: resume.checkedAgainst,
    main,
    recheck,
    state: resume.state,
  })}\n`;
}

/** The operand's refusal, naming both actions and the usage; undefined when the operand is write or read. */
function operandError(operand: string | undefined): CommandError | undefined {
  if (operand === "write" || operand === "read") {
    return undefined;
  }
  const given = operand === undefined ? "" : ` not "${operand}",`;
  return new CommandError(
    `plan resume needs write or read as its operand,${given} such as ${USAGE}.`,
  );
}

async function writeCommand(context: CommandContext, issue: string) {
  const { deps, json } = context;
  // Refused before the state is read from stdin, so a session with no spawn environment never waits on a terminal.
  const missing = spawnEnvError(deps.env);
  if (missing !== undefined) {
    throw new CommandError(missing);
  }
  const target = await issueOf(context, issue);
  const ports = resumePortsOf(deps, await deps.root(), target);
  const state = await deps.stdin();
  const written = await refused(() => writeResume(ports, state));
  const text = json
    ? `${JSON.stringify({ issue: Number(target.number), ...written })}\n`
    : writeText(target.number, written);
  deps.stdout(text);
}

async function readCommand(context: CommandContext, issue: string) {
  const { deps, json } = context;
  const target = await issueOf(context, issue);
  const ports = resumePortsOf(deps, await deps.root(), target);
  const found = await refused(() => readResume(ports));
  deps.stdout(
    json
      ? readJson(Number(target.number), found)
      : readText(target.number, found),
  );
}

export const resumeCommand: Command = {
  summary:
    "write or read the Resume comment of an issue, the resume state of parked work (#2231)",
  operand: "action",
  options: { issue: "string" },
  help: resumeHelp,
  async run(context) {
    const { options, operand } = context;
    const refusal = operandError(operand);
    if (refusal !== undefined) {
      throw refusal;
    }
    const action = operand ?? "";
    const issue = typeof options.issue === "string" ? options.issue.trim() : "";
    if (issue === "") {
      throw new CommandError(
        `plan resume ${action} needs --issue <number>: the issue whose Resume comment it is, such as --issue 2231.`,
      );
    }
    if (action === "write") {
      await writeCommand(context, issue);
    } else {
      await readCommand(context, issue);
    }
    return 0;
  },
};
