// `decision post` (ADR 0191, #2251, #2254, #2259): the dispatcher. `brief` files a decision brief from stdin
// (decision-post-brief.ts), `verdict` posts a challenger's verdict (decision-post-verdict.ts), and `reading` posts a
// reading on a decision's issue (decision-post-reading.ts). This file reads the operand and the flags, then runs one.
import { DecisionError, postBrief } from "../decision/index.js";
import type { Command } from "../runtime/index.js";
import {
  briefOptionsOf,
  briefPorts,
  supersedesOf,
} from "./decision-post-brief.js";
import * as help from "./decision-post-help.js";
import { FAILED, USAGE, fail } from "./decision-post-fail.js";
import { postOneReading } from "./decision-post-reading.js";
import { postOneVerdict } from "./decision-post-verdict.js";
import { openLedger } from "./ledger-commands.js";

const post: Command = {
  summary:
    "file a decision brief from stdin as a shape:decision issue (with decision-research-first on, only a researcher session files one), post a challenger's verdict on one or a reading on a decision's issue from stdin, under the sender line and the recorded model, and record the event for a brief or verdict",
  operand: "kind",
  options: {
    issue: "string",
    "outside-product": "boolean",
    supersedes: "string",
  },
  help: help.postHelp,
  async run(context) {
    const { operand, deps, json } = context;
    if (context.options["supersedes"] !== undefined && operand !== "brief") {
      return fail(
        context,
        "--supersedes names the earlier decision a brief supersedes, so only decision post brief reads it: drop it from this command, which posts a verdict or a reading.",
        USAGE,
      );
    }
    if (operand === "verdict") {
      return postOneVerdict(context);
    }
    if (operand === "reading") {
      return postOneReading(context);
    }
    if (operand !== "brief") {
      return fail(
        context,
        "decision post takes one operand, brief, verdict or reading: run `harness decision post brief < brief.md`, `harness decision post verdict --issue <n> < verdict.md`, or `harness decision post reading --issue <n> < reading.md`, with the body on stdin.",
        USAGE,
      );
    }
    const supersedes = supersedesOf(context.options);
    if ("error" in supersedes) {
      return fail(context, supersedes.error, USAGE);
    }
    try {
      const opened = await openLedger(context);
      if ("error" in opened) {
        return fail(context, opened.error, FAILED);
      }
      const root = await deps.root();
      // With decision-research-first on, the brief's reversibility section must carry its five lines (#2471); off, it is main's.
      const filed = await postBrief(
        briefPorts(context, root, opened.ledger),
        await deps.stdin(),
        await briefOptionsOf(deps.fs, root, supersedes.options),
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
