import type { CommandContext } from "../runtime/index.js";
import { linkPullRequest } from "./pr-link.js";
import { evidenceAfterOpen } from "./pr-open-evidence.js";
import { nextAfterOpen } from "./pr-open-next.js";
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
  const next = await nextAfterOpen(context, url, commands);
  for (const warning of evidence) {
    deps.stderr(`warning: ${warning}\n`);
  }
  if (next.warning !== undefined) {
    deps.stderr(`warning: ${next.warning}\n`);
  }
  if (!json && next.command !== undefined) {
    deps.stderr(`Next: ${next.command}\n`);
  }
  const all = [
    ...warnings,
    ...(reviewWarning === undefined ? [] : [reviewWarning]),
    ...evidence,
    ...(next.warning === undefined ? [] : [next.warning]),
  ];
  deps.stdout(
    json
      ? `${JSON.stringify({ url, warnings: all, next: next.command ?? null })}\n`
      : `${url}\n`,
  );
}
