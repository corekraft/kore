// `decision post brief` (ADR 0191, #2251): a researcher's decision brief, read from stdin, filed as a
// shape:decision issue under its sender line and recorded model, then decision.brief-posted is recorded.
// The ledger opens before anything is filed, so a missing ledger files nothing.
import {
  DecisionError,
  postBrief,
  type BriefPorts,
} from "../decision/index.js";
import type { Ledger } from "../ledger/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import * as help from "./decision-post-help.js";
import { openLedger } from "./ledger-commands.js";

const FAILED = 1;
const USAGE = 2;

/** Prints an expected failure as the command's message, plus a JSON object first under --json. */
function fail({ json, deps }: CommandContext, message: string, code: number) {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return code;
}

/** The issue's number from the URL `gh issue create` prints, such as https://github.com/o/r/issues/12. */
const ISSUE_URL = /\/issues\/(\d+)\s*$/;

function ports(context: CommandContext, root: string, ledger: Ledger) {
  const { deps } = context;
  const result: BriefPorts = {
    env: deps.env,
    async file({ title, body, label }) {
      // The body goes in on stdin, so a long brief never reaches the argument list.
      const done = await deps.runner.run(
        "gh",
        [
          "issue",
          "create",
          "--title",
          title,
          "--label",
          label,
          "--body-file",
          "-",
        ],
        { cwd: root, input: body },
      );
      if (done.code !== 0) {
        throw new DecisionError(
          `gh issue create failed: ${done.stderr.trim()}. Check \`gh auth status\` and that the label ${label} exists, then rerun the same command.`,
        );
      }
      const url = done.stdout.trim();
      const number = ISSUE_URL.exec(url)?.[1];
      if (number === undefined) {
        throw new DecisionError(
          `gh issue create printed "${url}", not an issue URL, so the new issue's number is unknown. Find the brief on GitHub before filing it again.`,
        );
      }
      return { number: Number(number), url };
    },
    async record(event) {
      const written = await ledger.record({
        source: "claude",
        kind: "decision.brief-posted",
        occurredAt: deps.clock.now().toISOString(),
        number: event.number,
        label: event.label,
        role: event.role,
        session: event.session,
        writerModel: event.writerModel,
      });
      return written.ok
        ? { ok: true }
        : { ok: false, message: written.message };
    },
  };
  return result;
}

const post: Command = {
  summary:
    "file a decision brief from stdin as a shape:decision issue, under the sender line and the recorded model, and record decision.brief-posted",
  operand: "brief",
  options: {},
  help: help.postHelp,
  async run(context) {
    const { operand, deps, json } = context;
    if (operand !== "brief") {
      return fail(
        context,
        "decision post takes one operand, brief: run `harness decision post brief < brief.md`, with the brief on stdin.",
        USAGE,
      );
    }
    try {
      const opened = await openLedger(context);
      if ("error" in opened) {
        return fail(context, opened.error, FAILED);
      }
      const filed = await postBrief(
        ports(context, await deps.root(), opened.ledger),
        await deps.stdin(),
      );
      deps.stdout(
        json
          ? `${JSON.stringify({ number: filed.number, url: filed.url })}\n`
          : `Filed brief issue #${filed.number}: ${filed.url}\n`,
      );
      return 0;
    } catch (error) {
      if (error instanceof DecisionError) {
        return fail(context, error.message, FAILED);
      }
      throw error;
    }
  },
};

/** The post command, merged into the `decision` group. */
export const postCommands: Record<string, Command> = { post };
