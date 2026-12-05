import { markerAuthorsOn } from "../decision/index.js";
import type { CommandContext } from "../runtime/index.js";
import {
  trustedIssueComments,
  type MarkerComment,
} from "./marker-author-reads.js";
import { markerTrustOf } from "./poll-helpers.js";

export { MARKER_AUTHORS_HELP } from "../marker-author/index.js";

type Result<T> = { readonly value: T } | { readonly error: string };

export async function authoredCommentsOf(
  context: CommandContext,
  repo: string,
  issue: number,
): Promise<Result<readonly MarkerComment[] | undefined>> {
  const { fs } = context.deps;
  const root = await context.deps.root();
  const trust = await markerTrustOf(
    context,
    (await markerAuthorsOn(fs, root)) === true,
  );
  if ("error" in trust) {
    return trust;
  }
  if (trust.value === undefined) {
    return { value: undefined };
  }
  return trustedIssueComments(context, repo, issue, trust.value);
}
