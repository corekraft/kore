// The route check's ports for `decision post verdict` (#2254): the verdicts on the brief issue, read through
// gh, and decision.route-checked recorded through the ledger. The command hands them to recordVerdictRoute
// once the verdict is posted; the brief itself is read through the verdict's own ports.
import { DecisionError, type RoutePorts } from "../decision/index.js";
import { numberedIssue } from "../idea/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";

/** The route check's ports: the verdicts on the brief issue, read through gh, and decision.route-checked through the ledger. */
export function routePorts(
  context: CommandContext,
  root: string,
  ledger: Ledger,
): Omit<RoutePorts, "brief"> {
  const { deps } = context;
  return {
    async verdicts(issue) {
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
      return commentBodiesOf(done.stdout, issue);
    },
    async recordRoute(event) {
      const written = await ledger.record({
        source: "claude",
        kind: "decision.route-checked",
        occurredAt: deps.clock.now().toISOString(),
        number: event.number,
        checkDoor: event.checkDoor,
        challengerDoor: event.challengerDoor,
      });
      return written.ok
        ? { ok: true }
        : { ok: false, message: written.message };
    },
  };
}

/** The bodies of a `gh issue view --json comments` reply, in order; refused when it names no comment list. */
function commentBodiesOf(stdout: string, issue: number): string[] {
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
  return comments.map((comment: unknown) =>
    typeof comment === "object" &&
    comment !== null &&
    "body" in comment &&
    typeof comment.body === "string"
      ? comment.body
      : "",
  );
}
