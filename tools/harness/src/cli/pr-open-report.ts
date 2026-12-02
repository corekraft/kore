import type { CommandContext } from "../runtime/index.js";
import { linkPullRequest } from "./pr-link.js";
import { evidenceAfterOpen } from "./pr-open-evidence.js";
import { startReviewAtOpen } from "./pr-open-review.js";

/**
 * Links the pull request gh just opened to its writer and the idea it serves, runs pr evidence
 * for it with the --run commands, then prints its URL. A link problem or an evidence warning is a
 * warning on stderr: it never fails the open, because the pull request already exists.
 */
export async function reportOpened(
  context: CommandContext,
  url: string,
  warnings: readonly string[],
  idea: string,
  commands: readonly string[],
): Promise<void> {
  const { deps, json } = context;
  const linkWarning = await linkPullRequest(deps, url, idea);
  if (linkWarning !== undefined) {
    deps.stderr(`warning: ${linkWarning}\n`);
  }
  // Started before evidence runs, so the review runs beside it and CI; a failure to start is a warning only.
  const reviewWarning = await startReviewAtOpen(context, url);
  if (reviewWarning !== undefined) {
    deps.stderr(`warning: ${reviewWarning}\n`);
  }
  const evidence = await evidenceAfterOpen(context, url, commands);
  for (const warning of evidence) {
    deps.stderr(`warning: ${warning}\n`);
  }
  const all = [
    ...warnings,
    ...(reviewWarning === undefined ? [] : [reviewWarning]),
    ...evidence,
  ];
  deps.stdout(
    json ? `${JSON.stringify({ url, warnings: all })}\n` : `${url}\n`,
  );
}
