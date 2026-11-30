// The reads the flow limits take from outside the ledger: each manifest flag's on state, and the pull requests from GitHub. It combines the two readers, and a refusal from either comes back as its error. Read-only.
import type { FlagFacts, PullRequestFacts } from "../flow/index.js";
import type { CommandContext } from "../runtime/index.js";
import { flagStatesOf } from "./flow-constraint-flags.js";
import { pullRequestsOf } from "./flow-constraint-pulls.js";

export interface LimitReads {
  flags: FlagFacts[];
  pulls: PullRequestFacts[];
}

/** The flags and the pull requests the flow limits count, as of the given time; the first refusal stands. */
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
