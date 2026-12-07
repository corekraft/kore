import type { CommandContext } from "../runtime/index.js";
import { NONE } from "./declaration.js";
import { parseDiff } from "./diff.js";
import { withManifestSides } from "./manifest-source.js";
import { hintsOf } from "./precheck-pattern.js";
import { apiFor, readDiff, readPr } from "./pr-read.js";
import {
  listMerged,
  noneRuleOf,
  recordPath,
  replayRecord,
  writeNoneReplay,
  type NoneReplayRecord,
  type ReplayLabel,
} from "./none-replay.js";
import { assess } from "./verdict.js";

async function matchesNone(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
): Promise<boolean> {
  const view = await readPr(context, root, repo, pr);
  const read = await readDiff(context, root, repo, pr, view);
  const api = apiFor(context, root, repo, pr, read.local);
  const files = await withManifestSides(
    parseDiff(read.text),
    api,
    repo,
    view.baseSha,
    view.headSha,
  );
  const hints = await hintsOf(NONE, api, repo, view, files);
  return assess(NONE, hints, files).patternMatches;
}

export async function runNoneReplay(
  context: CommandContext,
  root: string,
  repo: string,
  options: {
    limit: number;
    labels: Readonly<Record<number, ReplayLabel>>;
    generatedAt: string;
  },
): Promise<{ record: NoneReplayRecord; path: string }> {
  const merged = await listMerged(context, root, repo, options.limit);
  const record = await replayRecord({
    merged,
    matchOf: (pr) => matchesNone(context, root, repo, pr),
    labels: options.labels,
    generatedAt: options.generatedAt,
    rule: await noneRuleOf(context.deps.fs, root),
  });
  await writeNoneReplay(context.deps.fs, root, record);
  return { record, path: recordPath(root) };
}
