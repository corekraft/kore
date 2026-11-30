// `decision post brief` (ADR 0191, #2251): a researcher's decision brief, read from stdin, filed as a
// shape:decision issue under its sender line and recorded model, then decision.brief-posted is recorded.
// The ledger opens before anything is filed, so a missing ledger files nothing. `decision post reading`
// (#2259) posts a reading on a decision's issue and is dispatched to decision-post-reading.ts.
import {
  DecisionError,
  decisionResearchFirstOn,
  decisionTwoWayCheckOn,
  postBrief,
  postVerdict,
  recordVerdictRoute,
  type BriefPorts,
  type PostedVerdict,
  type RoutePorts,
  type VerdictPorts,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import { IdeaError, numberedIssue } from "../idea/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import * as help from "./decision-post-help.js";
import { postOneReading } from "./decision-post-reading.js";
import { routePorts } from "./decision-post-route.js";
import { type Opened, openLedger } from "./ledger-commands.js";

/** The ledger openLedger opens, named through its result so this file needs no import of its own. */
type Ledger = Extract<Opened, { ledger: unknown }>["ledger"];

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

/** The verdict's ports: the brief and the comment through gh, and decision.verdict through the ledger. */
function verdictPorts(
  context: CommandContext,
  root: string,
  ledger: Ledger,
): VerdictPorts & RoutePorts {
  const { deps } = context;
  return {
    env: deps.env,
    async brief(issue) {
      const { number, repo } = await numberedIssue(
        deps.runner,
        root,
        String(issue),
      );
      const done = await deps.runner.run(
        "gh",
        ["issue", "view", number, "--repo", repo, "--json", "body"],
        { cwd: root },
      );
      if (done.code !== 0) {
        throw new DecisionError(
          `gh issue view failed for issue #${issue}: ${done.stderr.trim()}. Check \`gh auth status\` and that the issue exists.`,
        );
      }
      const body = briefBodyOf(done.stdout);
      if (body === undefined) {
        throw new DecisionError(
          `gh issue view printed no body for issue #${issue}, so its brief cannot be read. Check the issue on GitHub.`,
        );
      }
      return body;
    },
    async comment(issue, body) {
      const { number, repo } = await numberedIssue(
        deps.runner,
        root,
        String(issue),
      );
      // The body goes in on stdin, so a long verdict never reaches the argument list.
      const done = await deps.runner.run(
        "gh",
        ["issue", "comment", number, "--repo", repo, "--body-file", "-"],
        { cwd: root, input: body },
      );
      if (done.code !== 0) {
        throw new DecisionError(
          `gh issue comment failed for issue #${issue}: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun the same command.`,
        );
      }
      return done.stdout.trim();
    },
    record: verdictRecord(context, ledger),
    ...routePorts(context, root, ledger),
  };
}

/** Records decision.verdict: the door and flags, and the challenger's session, model and brief digest. */
function verdictRecord(
  context: CommandContext,
  ledger: Ledger,
): VerdictPorts["record"] {
  const { deps } = context;
  return async (event) => {
    const written = await ledger.record({
      source: "claude",
      kind: "decision.verdict",
      occurredAt: deps.clock.now().toISOString(),
      number: event.number,
      door: event.door,
      escalates: event.escalates,
      outsideProduct: event.outsideProduct,
      role: event.role,
      session: event.session,
      writerModel: event.writerModel,
      digest: event.digest,
    });
    return written.ok ? { ok: true } : { ok: false, message: written.message };
  };
}

/** The body of a `gh issue view --json body` reply, or undefined when it names none. */
function briefBodyOf(stdout: string): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null || !("body" in parsed)) {
    return undefined;
  }
  return typeof parsed.body === "string" ? parsed.body : undefined;
}

/**
 * Prints the posted verdict: one object under --json, else one line. With decision-two-way-check off both are
 * main's; on, the object also names whether a rerun found the verdict on the issue and posted nothing.
 */
function printVerdict(
  context: CommandContext,
  posted: PostedVerdict,
  twoWayCheck: boolean,
): void {
  const { deps, json } = context;
  if (json) {
    const shown = twoWayCheck
      ? { number: posted.number, url: posted.url, reused: posted.reused }
      : { number: posted.number, url: posted.url };
    deps.stdout(`${JSON.stringify(shown)}\n`);
  } else if (posted.reused) {
    deps.stdout(
      `Verdict on brief #${posted.number} was already posted: ${posted.url}. Nothing was posted; its route is recorded.\n`,
    );
  } else {
    deps.stdout(`Posted verdict on brief #${posted.number}: ${posted.url}\n`);
  }
}

/**
 * `decision post verdict --issue <n>`: a challenger's verdict on brief <n>, read from stdin, posted as a
 * comment under the sender line and the recorded model, then decision.verdict is recorded.
 */
async function postOneVerdict(context: CommandContext) {
  const { options, deps } = context;
  const issue =
    typeof options["issue"] === "string" ? options["issue"].trim() : "";
  if (issue === "") {
    return fail(
      context,
      "decision post verdict needs --issue <number>: the brief's issue, such as --issue 2241, with the verdict on stdin.",
      USAGE,
    );
  }
  if (!/^[1-9]\d*$/.test(issue)) {
    return fail(
      context,
      `--issue "${issue}" is not an issue number: give the number alone, such as 2241.`,
      USAGE,
    );
  }
  try {
    // The ledger opens first, so a missing ledger fails before anything is posted.
    const opened = await openLedger(context);
    if ("error" in opened) {
      return fail(context, opened.error, FAILED);
    }
    const root = await deps.root();
    // With decision-two-way-check off the post is main's: no route is checked and no comment is read (#2254).
    const twoWayCheck = await decisionTwoWayCheckOn(deps.fs, root);
    const links = verdictPorts(context, root, opened.ledger);
    const posted = await postVerdict(links, await deps.stdin(), {
      issue: Number(issue),
      outsideProduct: options["outside-product"] === true,
      twoWayCheck,
    });
    if (twoWayCheck) {
      // The route is checked once the verdict is on record, so the check reads it back from the issue.
      await recordVerdictRoute(links, {
        issue: posted.number,
        url: posted.url,
        door: posted.door,
        session: posted.session,
        digest: posted.digest,
      });
    }
    printVerdict(context, posted, twoWayCheck);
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
}

const post: Command = {
  summary:
    "file a decision brief from stdin as a shape:decision issue (with decision-research-first on, only a researcher session files one), post a challenger's verdict on one or a reading on a decision's issue from stdin, under the sender line and the recorded model, and record the event for a brief or verdict",
  operand: "kind",
  options: { issue: "string", "outside-product": "boolean" },
  help: help.postHelp,
  async run(context) {
    const { operand, deps, json } = context;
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
    try {
      const opened = await openLedger(context);
      if ("error" in opened) {
        return fail(context, opened.error, FAILED);
      }
      const root = await deps.root();
      // With decision-research-first on, the brief's reversibility section must carry its five lines (#2471); off, it is main's.
      const researchFirst = await decisionResearchFirstOn(deps.fs, root);
      const filed = await postBrief(
        ports(context, root, opened.ledger),
        await deps.stdin(),
        { researchFirst },
      );
      deps.stdout(
        json
          ? `${JSON.stringify({ number: filed.number, url: filed.url })}\n`
          : `Filed brief issue #${filed.number}: ${filed.url}\n`,
      );
      return 0;
    } catch (error) {
      if (error instanceof DecisionError || error instanceof FlagError) {
        return fail(context, error.message, FAILED);
      }
      throw error;
    }
  },
};

/** The post command, merged into the `decision` group. */
export const postCommands: Record<string, Command> = { post };
