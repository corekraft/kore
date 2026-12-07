import type { CommandContext } from "../runtime/index.js";
import {
  listMerged,
  recordPath,
  replayRecord,
  writeNoneReplay,
  type NoneReplayRecord,
  type ReplayLabel,
} from "./none-replay.js";
import { matchesNone } from "./none-replay-match.js";
import { checkedRule } from "./rule-bundle.js";

export async function runNoneReplay(
  context: CommandContext,
  root: string,
  repo: string,
  options: {
    limit: number;
    labels: Readonly<Record<number, ReplayLabel>>;
    generatedAt: string;
    bundled: Readonly<Record<string, string>> | undefined;
  },
): Promise<{ record: NoneReplayRecord; path: string }> {
  const rule = await checkedRule(context.deps.fs, root, options.bundled);
  const merged = await listMerged(context, root, repo, options.limit);
  const record = await replayRecord({
    merged,
    matchOf: (pr) => matchesNone(context, root, repo, pr),
    labels: options.labels,
    generatedAt: options.generatedAt,
    rule,
  });
  await writeNoneReplay(context.deps.fs, root, record);
  return { record, path: recordPath(root) };
}
