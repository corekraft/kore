// The route check's ports for `decision post verdict` (#2254): the comments on the brief issue, read through gh,
// whether the ledger holds a verdict's events, and decision.route-checked recorded through the ledger. The command
// hands them to postVerdict and recordVerdictRoute; the brief itself is read through the verdict's own ports.
import {
  DecisionError,
  type IssueComment,
  type RoutePorts,
} from "../decision/index.js";
import { numberedIssue } from "../idea/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";

/** The route check's ports: the comments on the brief issue, read through gh; the ledger's record of a verdict; and decision.route-checked through the ledger. */
export function routePorts(
  context: CommandContext,
  root: string,
  ledger: Ledger,
): Omit<RoutePorts, "brief"> {
  const { deps } = context;
  return {
    async comments(issue) {
      const { number, repo } = await numberedIssue(
        deps.runner,
        root,
        String(issue),
      );
      const done = await deps.runner.run(
        "gh",
        ["issue", "view", number, "--repo", repo, "--json", "comments"],
        { cwd: root },
      );
      if (done.code !== 0) {
        throw new DecisionError(
          `gh issue view failed for issue #${issue}: ${done.stderr.trim()}. Check \`gh auth status\` and that the issue exists.`,
        );
      }
      return commentsOf(done.stdout, issue);
    },
    async recorded(kind, issue, session, digest) {
      const listed = await ledger.list({ kind, session });
      return listed.events.some(
        (event) => event.number === issue && event.digest === digest,
      );
    },
    async recordRoute(event) {
      const written = await ledger.record({
        source: "claude",
        kind: "decision.route-checked",
        occurredAt: deps.clock.now().toISOString(),
        number: event.number,
        checkDoor: event.checkDoor,
        challengerDoor: event.challengerDoor,
        session: event.session,
        digest: event.digest,
      });
      return written.ok
        ? { ok: true }
        : { ok: false, message: written.message };
    },
  };
}

/** The comments of a `gh issue view --json comments` reply, in order; refused when it names no comment list. */
function commentsOf(stdout: string, issue: number): IssueComment[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    parsed = undefined;
  }
  const comments =
    typeof parsed === "object" && parsed !== null && "comments" in parsed
      ? parsed.comments
      : undefined;
  if (!Array.isArray(comments)) {
    throw new DecisionError(
      `gh issue view printed no comment list for issue #${issue}, so its verdicts cannot be read. Check the issue on GitHub.`,
    );
  }
  return comments.map((comment: unknown) => commentOf(comment));
}

/** The body and URL of a comment as gh printed it; a field that is absent or not a string reads as empty. */
function commentOf(comment: unknown): IssueComment {
  const fields: Record<string, unknown> =
    typeof comment === "object" && comment !== null ? { ...comment } : {};
  return { body: textOf(fields["body"]), url: textOf(fields["url"]) };
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}
