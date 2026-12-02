// `decision post verdict` (ADR 0191, #2254): a challenger's verdict on a brief, read from stdin, posted and recorded,
// and its route checked. Moved out of decision-post-commands.ts so that file stays within its line budget (#2777).
import {
  DecisionError,
  decisionTwoWayCheckOn,
  postVerdict,
  recordVerdictRoute,
  type PostedVerdict,
  type RoutePorts,
  type VerdictPorts,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import { IdeaError, numberedIssue } from "../idea/index.js";
import type { CommandContext } from "../runtime/index.js";
import { FAILED, USAGE, fail } from "./decision-post-fail.js";
import { routePorts } from "./decision-post-route.js";
import { type Opened, openLedger } from "./ledger-commands.js";

/** The ledger openLedger opens, named through its result so this file needs no import of its own. */
type Ledger = Extract<Opened, { ledger: unknown }>["ledger"];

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
export async function postOneVerdict(context: CommandContext) {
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
