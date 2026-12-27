import type { Runner } from "../runtime/index.js";
import type { MergeCommandPort } from "./bump-checklist-merge.js";

export function harnessMergeCommand(runner: Runner): MergeCommandPort {
  return {
    async isMerged(pullRequest) {
      const { stdout } = await runner.run("gh", [
        "pr",
        "view",
        String(pullRequest),
        "--json",
        "state",
        "--jq",
        ".state",
      ]);
      return stdout.trim() === "MERGED";
    },
    async merge(pullRequest) {
      await runner.run("harness", ["judge", "merge", String(pullRequest)]);
    },
  };
}
