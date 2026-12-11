import { isDeclarationLine, splitSummary } from "../evidence/index.js";
import {
  authorMarker,
  JudgeError,
  parseDeclaration,
  readAuthors,
} from "../judge/index.js";
import type { Command, CommandContext, CommandHelp } from "../runtime/index.js";
import { signedBody, withoutSender } from "../sender/index.js";
import { failed, prNumber, repoOf } from "./judge-shared.js";
import { readPrBody } from "./pr-open-body.js";

const USAGE =
  "Run `harness pr body <pr> --body <summary> | --body-file <path>`.";
const COMMAND = "pr body";
const RERUN = "`harness pr body`";

interface View {
  body: string;
  state: string;
}

function parsedJson(stdout: string): unknown {
  try {
    return JSON.parse(stdout);
  } catch {
    return undefined;
  }
}

function isView(value: unknown): value is View {
  return (
    typeof value === "object" &&
    value !== null &&
    "body" in value &&
    typeof value.body === "string" &&
    "state" in value &&
    typeof value.state === "string"
  );
}

function viewOf(stdout: string, pr: number): View {
  const view = parsedJson(stdout);
  if (!isView(view)) {
    throw new JudgeError(
      `gh returned unreadable output for PR #${pr}. Check \`gh auth status\`, then rerun harness pr body.`,
    );
  }
  return { body: view.body, state: view.state };
}

async function summaryOf(context: CommandContext): Promise<string> {
  const { deps } = context;
  const summary = await readPrBody(
    {
      inline: context.options["body"],
      file: context.options["body-file"],
    },
    { fs: deps.fs, cwd: deps.cwd },
    RERUN,
  );
  if (summary.trim() === "") {
    throw new JudgeError(`Missing --body or --body-file. ${USAGE}`);
  }
  return summary;
}

async function viewOfPr(
  context: CommandContext,
  pr: number,
  repo: string,
): Promise<View> {
  const { deps } = context;
  const done = await deps.runner.run(
    "gh",
    ["pr", "view", String(pr), "--repo", repo, "--json", "body,state"],
    { cwd: await deps.root() },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `gh pr view failed for PR #${pr}: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun harness pr body.`,
    );
  }
  return viewOf(done.stdout, pr);
}

function onlyAuthorOf(
  body: string,
): { session: string; model: string } | undefined {
  const authors = readAuthors(body);
  return authors.length === 1 ? authors[0] : undefined;
}

function reservedLineIn(summary: string): string | undefined {
  return summary
    .split("\n")
    .find((line) => isDeclarationLine(line) || readAuthors(line).length > 0);
}

function rewrittenBody(current: string, summary: string): string {
  const reserved = reservedLineIn(summary);
  if (reserved !== undefined) {
    throw new JudgeError(
      `The new summary carries the line "${reserved.trim()}", which the PR body keeps for its declaration, its Evidence section or its author marker. Take that line out of the summary, then rerun harness pr body. Nothing was edited.`,
    );
  }
  const parts = splitSummary(withoutSender(current));
  if ("error" in parts) {
    throw new JudgeError(parts.error);
  }
  const author = onlyAuthorOf(current);
  const marker = author === undefined ? "" : `${authorMarker(author)}\n`;
  const text = summary.trim();
  return `${marker}${text === "" ? "" : `${text}\n\n`}${parts.rest}`;
}

function declarationFault(current: string, next: string): string | undefined {
  const before = parseDeclaration(withoutSender(current));
  if (!before.ok) {
    return undefined;
  }
  const after = parseDeclaration(next);
  if (!after.ok) {
    return `The new summary would leave the PR body with no declaration the judge's precheck can read: ${after.reason} Take that line out of the summary, then rerun harness pr body. Nothing was edited.`;
  }
  if (JSON.stringify(after) !== JSON.stringify(before)) {
    return "The new summary would change the declaration the judge's precheck reads, such as its Idea, Expand step, Reason, No flag, Live run or Safety pattern line. Take that line out of the summary, then rerun harness pr body. Nothing was edited.";
  }
  return undefined;
}

export async function prBodyRun(context: CommandContext): Promise<number> {
  const { deps } = context;
  try {
    const pr = prNumber(context.operand, USAGE);
    const repo = await repoOf(context);
    const summary = await summaryOf(context);
    const view = await viewOfPr(context, pr, repo);
    if (view.state !== "OPEN") {
      throw new JudgeError(
        `PR #${pr} is ${view.state.toLowerCase()}, so its summary cannot be rewritten. Only an open pull request's body can change; open a new one with harness pr open.`,
      );
    }
    const next = rewrittenBody(view.body, summary);
    const fault = declarationFault(view.body, next);
    if (fault !== undefined) {
      throw new JudgeError(fault);
    }
    const signed = signedBody(deps.env, COMMAND, next);
    if ("error" in signed) {
      throw new JudgeError(signed.error);
    }
    const done = await deps.runner.run(
      "gh",
      ["pr", "edit", String(pr), "--repo", repo, "--body-file", "-"],
      { cwd: await deps.root(), input: signed.body },
    );
    if (done.code !== 0) {
      throw new JudgeError(
        `gh pr edit failed for PR #${pr}: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun harness pr body.`,
      );
    }
    deps.stdout(
      context.json
        ? `${JSON.stringify({ pr, rewritten: true })}\n`
        : `PR #${pr}: summary rewritten. The declaration and the Evidence section are unchanged.\n`,
    );
    return 0;
  } catch (error) {
    return failed(context, error);
  }
}

const bodyHelp: CommandHelp = {
  purpose:
    "Replaces the summary of an open pull request's body with the one given. The sender line is written again to name pr body. The declaration lines (Refs or Closes, Idea, Expand step, Reason, Pattern override, No flag, Live run, Decision and Safety pattern), the Evidence section and the author marker stay exactly as the body holds them, so the judge's precheck reads the same declaration. Refuses a pull request that is not open, a missing summary, a summary that carries guardrail approval syntax, a summary that carries a declaration line, an Evidence heading or an author marker, a body with no Safety pattern line, and a summary that would change or break the declaration the judge's precheck reads, and edits nothing in those cases.",
  when: "When an open pull request's scope has widened and its summary no longer says what the change does, so the judge would send it back for the summary alone.",
  whenNot:
    "When the declaration or the Evidence section is wrong: pr body keeps both as they are. Reopen the pull request with pr open to change its declaration, or rerun pr evidence to rewrite its Evidence section.",
  flags: {
    body: "The new summary, given inline. Cannot be given with --body-file.",
    "body-file":
      "A path, relative to the working directory, to read the new summary from exactly as the file holds it. Cannot be given with --body.",
  },
  operand: "The pull request number, such as 2877.",
  examples: [
    {
      command: "harness pr body 2877 --body-file summary.md",
      shows:
        "PR 2877's summary replaced by the text of summary.md, with its sender line naming pr body and its declaration and Evidence section unchanged",
    },
  ],
  exits: [
    { code: 0, meaning: "the pull request's summary is rewritten" },
    {
      code: 1,
      meaning:
        "refused before the body was edited: no summary, a pull request that is not open, a body with no Safety pattern line, a summary that carries guardrail approval syntax, a summary that carries a declaration line, an Evidence heading or an author marker, a summary that would change or break the declaration the precheck reads, or a gh read or edit that failed",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "reads the pull request's body and state through a read-only gh pr view call, then replaces the whole body through gh pr edit; a refusal changes nothing",
  },
  seeAlso: ["pr open", "pr evidence", "pr check"],
};

export const prBodyCommand: Command = {
  summary:
    "Replaces the summary of an open pull request's body, keeping its declaration and Evidence section.",
  operand: "pr",
  options: { body: "string", "body-file": "string" },
  help: bodyHelp,
  run: prBodyRun,
};
