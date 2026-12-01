import { JudgeError, type PrView, type ReviewPorts } from "../judge/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext, RunResult } from "../runtime/index.js";
import { hcMessage, SessionRegistry, terminalsFor } from "../session/index.js";
import type { Terminals, TerminalError } from "../terminal/index.js";
import { openJudgeLedger } from "./judge-shared.js";
import { ghReviewIo } from "./review-gh.js";
import { settledReads } from "./review-settled.js";

const HARNESS = "skills/bin/harness.mjs";
const ROLE = "principles-review";

/** Refuses a terminal call hc failed with anything but not-found, with hc's message and the fix. */
function refuse(name: string, error: TerminalError): never {
  throw new JudgeError(
    `The Reviewer's terminal for ${name} was not ended: ${hcMessage(error)}. Fix that, then rerun \`harness review run\`.`,
  );
}

/**
 * Ends the Reviewer's hc terminal: kills it when it is live, then removes it. A session with no record or no
 * terminal, and a terminal hc no longer has (not-found from any call), is already ended. It writes no pane.closed
 * event: the judge's review.run event records the review.
 */
async function endReviewer(
  terminals: Terminals,
  registry: Pick<SessionRegistry, "read">,
  name: string,
): Promise<void> {
  const record = await registry.read(name);
  if (record?.terminal === undefined) {
    return;
  }
  const id = record.terminal;
  const target = await terminals.get(id);
  if ("error" in target) {
    if (target.error.kind === "not-found") {
      return;
    }
    refuse(name, target);
  }
  if (target.state === "live") {
    const killed = await terminals.kill(id);
    if ("error" in killed) {
      if (killed.error.kind === "not-found") {
        return;
      }
      refuse(name, killed);
    }
  }
  const removed = await terminals.remove(id);
  if ("error" in removed && removed.error.kind !== "not-found") {
    refuse(name, removed);
  }
}

/** Appends a review.run event for the PR, or refuses with the ledger's reason. */
async function recordReviewRun(
  { deps }: CommandContext,
  ledger: Ledger,
  pr: number,
  label: string,
  findings?: number,
): Promise<void> {
  const event = await ledger.record({
    source: "claude",
    kind: "review.run",
    occurredAt: deps.clock.now().toISOString(),
    number: pr,
    label,
    stage: "review",
    ...(findings === undefined ? {} : { findings }),
  });
  if (!event.ok) {
    throw new JudgeError(
      `The review.run event for PR #${pr} was rejected: ${event.message} Fix the ledger, then rerun \`harness review run ${pr}\`.`,
    );
  }
}

/**
 * The real ports of `review run`: the PR through gh, the Reviewer pane through the `session` tools
 * (so its launch records its tier source), its text from its report's summary, and the review.run events
 * through the judge's ledger.
 */
export async function sessionReviewPorts(
  context: CommandContext,
): Promise<ReviewPorts> {
  const { deps } = context;
  const root = await deps.root();
  const gh = await ghReviewIo(context);
  const ledger = await openJudgeLedger(context);
  const terminals = terminalsFor(deps);
  const registry = await SessionRegistry.open(deps);
  const tool = async (
    command: string,
    args: string[],
    what: string,
  ): Promise<string> => {
    const done: RunResult = await deps.runner.run(command, args, { cwd: root });
    if (done.code !== 0) {
      throw new JudgeError(
        `\`${what}\` failed: ${done.stderr.trim() || "no output"}. Fix that, then rerun \`harness review run\`.`,
      );
    }
    return done.stdout;
  };
  const harness = (...args: string[]) =>
    tool("node", [HARNESS, ...args], `harness ${args.slice(0, 2).join(" ")}`);
  return {
    view: (pr): Promise<PrView> => gh.view(pr),
    comment: (pr, body) => gh.comment(pr, body),
    spawn: async (name, brief) => {
      await harness(
        "session",
        "spawn",
        "--role",
        ROLE,
        "--name",
        name,
        "--brief",
        brief,
        "--no-wait",
      );
    },
    ...settledReads(harness),
    close: (name) => endReviewer(terminals, registry, name),
    record: (pr, label, findings) =>
      recordReviewRun(context, ledger, pr, label, findings),
  };
}
