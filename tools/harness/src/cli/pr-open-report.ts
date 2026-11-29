import type { CommandContext } from "../runtime/index.js";
import { linkPullRequest } from "./pr-link.js";
import { evidenceAfterOpen } from "./pr-open-evidence.js";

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
): Promise<void> {
  const { deps, json } = context;
  const linkWarning = await linkPullRequest(deps, url, idea);
  if (linkWarning !== undefined) {
    deps.stderr(`warning: ${linkWarning}\n`);
  }
  const evidence = await evidenceAfterOpen(
    context,
    url,
    context.lists?.["run"] ?? [],
  );
  for (const warning of evidence) {
    deps.stderr(`warning: ${warning}\n`);
  }
  const all = [...warnings, ...evidence];
  deps.stdout(
    json ? `${JSON.stringify({ url, warnings: all })}\n` : `${url}\n`,
  );
}
