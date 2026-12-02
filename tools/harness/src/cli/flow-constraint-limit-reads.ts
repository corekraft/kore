import type { FlagFacts, PullRequestFacts } from "../flow/index.js";
import type { CommandContext } from "../runtime/index.js";
import { flagStatesOf } from "./flow-constraint-flags.js";
import { pullRequestsOf } from "./flow-constraint-pulls.js";

export interface LimitReads {
  flags: FlagFacts[];
  pulls: PullRequestFacts[];
}

export async function limitReadsOf(
  context: CommandContext,
  asOf: Date,
): Promise<LimitReads | { error: string }> {
  const flags = await flagStatesOf(context);
  if ("error" in flags) {
    return flags;
  }
  const pulls = await pullRequestsOf(context, asOf);
  if ("error" in pulls) {
    return pulls;
  }
  return { flags, pulls };
}
