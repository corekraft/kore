import type { Repository } from "../config/index.js";
import { writePlatformState } from "./platform-state.js";

export interface RolloutHead {
  tag: string | undefined;
  treeClean: boolean;
}

export function recordedTag(head: RolloutHead): string | undefined {
  return head.treeClean ? head.tag : undefined;
}

export async function recordRolledOutTag(
  repository: Repository,
  head: RolloutHead,
): Promise<void> {
  await writePlatformState(repository, "ready", recordedTag(head));
}
