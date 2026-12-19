import type { Runner } from "../runtime/index.js";
import type { RolloutComment, RolloutGh } from "./notice-mirror.js";

export function rolloutGhOf(
  _runner: Pick<Runner, "run">,
  _repo: string,
): RolloutGh {
  return {
    async listComments(): Promise<RolloutComment[]> {
      return [];
    },
    async createComment(): Promise<RolloutComment> {
      return { url: "", body: "" };
    },
  };
}
