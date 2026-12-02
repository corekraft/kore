// `decision ask`: a pane's reserved question. It posts the question on the idea's issue, or a plain
// ticket's issue with --issue, under the sender line with the needs-info label, and records
// decision.routed to the owner, behind the decision-advisor flag (ADR 0120). A consent prompt is
// refused here and never routed.
import { askOwner, DecisionError } from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import { IdeaError } from "../idea/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { askPorts } from "./decision-ask-ports.js";
import { openLedger } from "./ledger-commands.js";
import { readTextOption } from "./text-option.js";
import * as help from "./decision-help.js";

const FAILED = 1;
const USAGE = 2;

/** The `harness decision ask` form, quoted in the usage error. */
const FORM =
  "harness decision ask (--idea <number or slug> | --issue <number>) --category <name> (--question <text> | --question-file <path>) (--action <text> | --action-file <path>) [--ledger]";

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

const ask: Command = {
  summary:
    "post a reserved question to the owner on an idea's issue, or a plain ticket's with --issue",
  options: {
    idea: "string",
    issue: "string",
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
    const idea = text(options, "idea");
    const issue = text(options, "issue");
    if (idea === "" && issue === "") {
      return fail(
        context,
        `Missing --idea or --issue; run \`${FORM}\`.`,
        USAGE,
      );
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
        askPorts(context, await deps.root(), opened.ledger),
        {
          ...(idea === "" ? {} : { idea }),
          ...(issue === "" ? {} : { issue }),
          category: text(options, "category"),
          question: question.text,
          action: action.text,
        },
      );
      deps.stdout(
        json
          ? `${JSON.stringify(asked)}\n`
          : `Asked the owner about ${asked.idea === undefined ? `the issue at ${asked.issue}` : `idea ${asked.idea}`}: ${asked.commentUrl}\n`,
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
