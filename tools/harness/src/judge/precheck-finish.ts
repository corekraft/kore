import type { CommandContext } from "../runtime/index.js";
import type { Check, Checks } from "./checks.js";
import type { ChangedFile } from "./diff.js";
import type { Declaration } from "./declaration.js";
import type { HostnameClaimReport } from "./hostname-claims.js";
import { withLiveRun, type LiveRunReport } from "./live-run.js";
import type { Api } from "./manifest-source.js";
import { lightFields, type LightFields } from "./precheck-light.js";

export type FinishedFields = LightFields & LiveRunReport;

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

export const readyOf = (
  verdict: { patternMatches: boolean },
  checks: Checks,
  hostnames: HostnameClaimReport,
  release: Check | undefined,
): boolean =>
  verdict.patternMatches &&
  Object.values(checks).every((c) => c.result === "pass") &&
  hostnames.refusals.length === 0 &&
  release?.result !== "fail";

export async function finishReport<T extends Finishable>(
  read: FinishRead,
  report: T,
): Promise<T & FinishedFields> {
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
