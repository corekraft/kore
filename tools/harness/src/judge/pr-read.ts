import type { CommandContext } from "../runtime/index.js";
import type { PrView } from "./checks.js";
import { localApi } from "./local-api.js";
import type { Api } from "./manifest-source.js";
import { readPrDiff, type PrDiff } from "./pr-diff.js";

import { FIX, fixFor, gh, PRECHECK, run } from "./pr-run.js";
import { readPr } from "./pr-view.js";

export { fixFor, gh, PRECHECK, readPr, run };

export function readDiff(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  view: PrView,
): Promise<PrDiff> {
  return readPrDiff(context.deps.runner, {
    root,
    repo,
    pr,
    fix: FIX,
    commits: { base: view.baseSha, head: view.headSha },
  });
}

const READS_BY_RUN = new WeakMap<
  CommandContext,
  Map<string, Promise<string>>
>();

const FILE_AT_COMMIT = /^repos\/[^/]+\/[^/]+\/contents\/.+\?ref=[0-9a-f]+$/;

function readsOfRun(context: CommandContext): Map<string, Promise<string>> {
  const reads = READS_BY_RUN.get(context) ?? new Map<string, Promise<string>>();
  READS_BY_RUN.set(context, reads);
  return reads;
}

function runOnce(
  context: CommandContext,
  root: string,
  args: readonly string[],
  pr: number,
): Promise<string> {
  if (!args.some((arg) => FILE_AT_COMMIT.test(arg))) {
    return run(context, root, args, pr);
  }
  const reads = readsOfRun(context);
  const key = args.join("\u0000");
  const cached = reads.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const read = run(context, root, args, pr);
  reads.set(key, read);
  return read;
}

export function apiFor(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  local: boolean,
): Api {
  const viaGh: Api = (args) => runOnce(context, root, args, pr);
  return local
    ? localApi(context.deps.runner, root, repo, context.deps.env, viaGh)
    : viaGh;
}
