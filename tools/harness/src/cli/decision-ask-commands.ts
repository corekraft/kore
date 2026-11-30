// `decision ask`: a pane's reserved question. It posts the question on the idea's issue under the
// sender line with the needs-info label, and records decision.routed to the owner, behind the
// decision-advisor flag (ADR 0120). A consent prompt is refused here and never routed.
import {
  askOutsideProductOn,
  askOwner,
  DecisionError,
  decisionFlagOn,
  type AskPorts,
  type IssueRead,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import { IdeaError, IdeaRepository, issueTarget } from "../idea/index.js";
import type { Ledger } from "../ledger/index.js";
import type { Command, CommandContext, Runner } from "../runtime/index.js";
import { openLedger } from "./ledger-commands.js";
import { readTextOption } from "./text-option.js";
import * as help from "./decision-help.js";

const FAILED = 1;
const USAGE = 2;

/** The `harness decision ask` form, quoted in the usage error. */
const FORM =
  "harness decision ask --idea <number or slug> --category <name> (--question <text> | --question-file <path>) (--action <text> | --action-file <path>) [--ledger]";

function text(options: CommandContext["options"], key: string): string {
  const value = options[key];
  return typeof value === "string" ? value.trim() : "";
}

/**
 * The question or the action, from its inline flag or from its file, trimmed as inline text is.
 * A refusal names the flag and the fix; nothing is asked when one comes back.
 */
async function askedText(
  { options, deps }: CommandContext,
  name: "question" | "action",
): Promise<{ text: string } | { error: string }> {
  const read = await readTextOption(
    { name, value: "<text>", noun: name, rerun: "`harness decision ask`" },
    { inline: options[name], file: options[`${name}-file`] },
    { fs: deps.fs, cwd: deps.cwd },
  );
  return "error" in read ? read : { text: read.text.trim() };
}

/** Prints an expected failure as the command's message, plus a JSON object first under --json. */
function fail({ json, deps }: CommandContext, message: string, code: number) {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return code;
}

/**
 * The body and comment bodies of a brief issue, read through `gh issue view`: the brief and the verdicts the
 * outside-product check counts. A failed call is refused with the fix; nothing is posted.
 */
export async function readIssue(
  runner: Runner,
  root: string,
  target: { readonly number: string; readonly repo: string },
): Promise<IssueRead> {
  const done = await runner.run(
    "gh",
    [
      "issue",
      "view",
      target.number,
      "--repo",
      target.repo,
      "--json",
      "body,comments",
    ],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw new DecisionError(
      `gh issue view failed for issue #${target.number}: ${done.stderr.trim()}. Check \`gh auth status\` and that the issue exists.`,
    );
  }
  return issueReadOf(done.stdout, target.number);
}

/**
 * The body and comment bodies of a `gh issue view --json body,comments` reply, in order. A reply with no
 * body, or with no comment list, is refused: without them the brief and its verdicts cannot be read.
 */
export function issueReadOf(stdout: string, number: string): IssueRead {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    parsed = undefined;
  }
  const reply: object =
    typeof parsed === "object" && parsed !== null ? parsed : {};
  if (!("body" in reply) || typeof reply.body !== "string") {
    throw new DecisionError(
      `gh issue view printed no body for issue #${number}, so whether it is a brief cannot be read. Check the issue on GitHub.`,
    );
  }
  if (!("comments" in reply) || !Array.isArray(reply.comments)) {
    throw new DecisionError(
      `gh issue view printed no comment list for issue #${number}, so its verdicts cannot be read. Check the issue on GitHub.`,
    );
  }
  const comments: unknown[] = reply.comments;
  return { body: reply.body, comments: comments.map(commentBodyOf) };
}

/** The body of a comment as gh printed it; a comment with no text body reads as empty, so it counts as no verdict. */
function commentBodyOf(comment: unknown): string {
  return typeof comment === "object" &&
    comment !== null &&
    "body" in comment &&
    typeof comment.body === "string"
    ? comment.body
    : "";
}

function ports(context: CommandContext, root: string, ledger: Ledger) {
  const { deps } = context;
  const result: AskPorts = {
    env: deps.env,
    flagOn: () => decisionFlagOn(deps.fs, root),
    outsideProductOn: () => askOutsideProductOn(deps.fs, root),
    read: (target) => readIssue(deps.runner, root, target),
    async target(ref) {
      const record = await new IdeaRepository(deps.fs, deps.clock, root).get(
        ref,
      );
      const at = await issueTarget(deps.runner, root, record);
      return { idea: record.number, ...at };
    },
    async label({ number, repo }, label) {
      const done = await deps.runner.run(
        "gh",
        ["issue", "edit", number, "--repo", repo, "--add-label", label],
        { cwd: root },
      );
      if (done.code !== 0) {
        throw new DecisionError(
          `gh issue edit failed for issue #${number}: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun the same command.`,
        );
      }
    },
    async post({ number, repo }, body) {
      const done = await deps.runner.run(
        "gh",
        ["issue", "comment", number, "--repo", repo, "--body", body],
        { cwd: root },
      );
      if (done.code !== 0) {
        throw new DecisionError(
          `gh issue comment failed for issue #${number}: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun the same command.`,
        );
      }
      return done.stdout.trim();
    },
    async record(event) {
      const written = await ledger.record({
        source: "claude",
        kind: "decision.routed",
        occurredAt: deps.clock.now().toISOString(),
        idea: event.idea,
        label: event.label,
        route: event.route,
        signal: event.signal,
        number: event.number,
        ...(event.pane === undefined ? {} : { pane: event.pane }),
      });
      return written.ok
        ? { ok: true }
        : { ok: false, message: written.message };
    },
  };
  return result;
}

const ask: Command = {
  summary: "post a reserved question to the owner on the idea's issue",
  options: {
    idea: "string",
    category: "string",
    question: "string",
    "question-file": "string",
    action: "string",
    "action-file": "string",
    ledger: "string",
  },
  help: help.askHelp,
  async run(context) {
    const { options, deps, json } = context;
    if (text(options, "idea") === "") {
      return fail(context, `Missing --idea; run \`${FORM}\`.`, USAGE);
    }
    try {
      const question = await askedText(context, "question");
      if ("error" in question) {
        return fail(context, question.error, FAILED);
      }
      const action = await askedText(context, "action");
      if ("error" in action) {
        return fail(context, action.error, FAILED);
      }
      // The ledger opens first, so a missing ledger fails before anything is posted.
      const opened = await openLedger(context);
      if ("error" in opened) {
        return fail(context, opened.error, FAILED);
      }
      const asked = await askOwner(
        ports(context, await deps.root(), opened.ledger),
        {
          idea: text(options, "idea"),
          category: text(options, "category"),
          question: question.text,
          action: action.text,
        },
      );
      deps.stdout(
        json
          ? `${JSON.stringify(asked)}\n`
          : `Asked the owner about idea ${asked.idea}: ${asked.commentUrl}\n`,
      );
      return 0;
    } catch (error) {
      if (
        error instanceof DecisionError ||
        error instanceof IdeaError ||
        error instanceof FlagError
      ) {
        return fail(context, error.message, FAILED);
      }
      throw error;
    }
  },
};

/** The ask command, merged into the `decision` group. */
export const askCommands: Record<string, Command> = { ask };
