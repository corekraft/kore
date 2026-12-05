import {
  DecisionError,
  markerAuthorsOn,
  type IssueComment,
  type RoutePorts,
} from "../decision/index.js";
import { numberedIssue } from "../idea/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import {
  trustedIssueComments,
  type AuthorTrust,
} from "./marker-author-reads.js";
import { markerTrustOf } from "./poll-helpers.js";

async function trustedCommentsOf(
  context: CommandContext,
  repo: string,
  issue: number,
  trust: AuthorTrust,
): Promise<IssueComment[]> {
  const read = await trustedIssueComments(context, repo, issue, trust);
  if ("error" in read) {
    throw new DecisionError(
      `gh could not read the comments on issue #${issue}, so its verdicts cannot be read: ${read.error} Check the issue on GitHub.`,
    );
  }
  return read.value.map(({ body, url }) => ({ body, url }));
}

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
      const trust = await markerTrustOf(
        context,
        (await markerAuthorsOn(deps.fs, root)) === true,
      );
      if ("error" in trust) {
        throw new DecisionError(trust.error);
      }
      if (trust.value !== undefined) {
        return trustedCommentsOf(context, repo, issue, trust.value);
      }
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

function commentOf(comment: unknown): IssueComment {
  const fields: Record<string, unknown> =
    typeof comment === "object" && comment !== null ? { ...comment } : {};
  return { body: textOf(fields["body"]), url: textOf(fields["url"]) };
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}
