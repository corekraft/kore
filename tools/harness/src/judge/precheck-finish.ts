import type { CommandContext } from "../runtime/index.js";
import type { ChangedFile } from "./diff.js";
import type { Declaration } from "./declaration.js";
import { withLiveRun } from "./live-run.js";
import type { Api } from "./manifest-source.js";
import { lightFields } from "./precheck-light.js";

export interface FinishRead {
  context: CommandContext;
  root: string;
  repo: string;
  api: Api;
  declaration: Extract<Declaration, { ok: true }>;
  files: readonly ChangedFile[];
  rawDiff: string;
}

interface Finishable {
  pr: number;
  head?: string;
  ok: boolean;
  unverified?: string[];
}

export async function finishReport<T extends Finishable>(
  read: FinishRead,
  report: T,
) {
  const light = await lightFields(
    read.context,
    read.root,
    read.declaration,
    read.files,
    read.rawDiff,
  );
  return withLiveRun(read.api, read.repo, read.declaration, {
    ...report,
    ...light,
  });
}
