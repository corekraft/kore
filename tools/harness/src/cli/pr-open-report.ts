import type { CommandContext } from "../runtime/index.js";
import { linkPullRequest } from "./pr-link.js";
import { evidenceAfterOpen } from "./pr-open-evidence.js";
import { startReviewAtOpen } from "./pr-open-review.js";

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
