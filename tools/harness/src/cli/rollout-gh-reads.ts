import { rolloutGhOf } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { trustedIssueComments } from "./marker-author-reads.js";
import { markerTrustFor } from "./poll-helpers.js";

type RolloutGh = ReturnType<typeof rolloutGhOf>;

export class CommentAuthorError extends Error {}

export async function rolloutGhFor(
  context: CommandContext,
  repo: string,
): Promise<{ value: RolloutGh } | { error: string }> {
  const gh = rolloutGhOf(context.deps.runner, repo);
  const trust = await markerTrustFor(context);
  if ("error" in trust) {
    return trust;
  }
  const authors = trust.value;
  if (authors === undefined) {
    return { value: gh };
  }
  return {
    value: {
      ...gh,
      async listComments(ticket) {
        const read = await trustedIssueComments(context, repo, ticket, authors);
        if ("error" in read) {
          throw new CommentAuthorError(read.error);
        }
        return read.value.map((comment) => ({
          url: comment.url,
          body: comment.body,
        }));
      },
    },
  };
}
