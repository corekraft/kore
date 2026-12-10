import type { Check } from "./checks.js";
import { liveRunCheck } from "./live-run-check.js";
import type { Api } from "./manifest-source.js";

export { liveRunCheck };

export const LIVE_RUN_UNVERIFIED =
  "live run on an empty target: the precheck reads the link, the pull request and the head commit, not whether the run passed";

export async function withLiveRun<
  T extends { pr: number; head?: string; ok: boolean; unverified?: string[] },
>(
  api: Api,
  repo: string,
  declaration: { noFlag?: string; liveRun?: string },
  report: T,
): Promise<T & { liveRun?: Check }> {
  if (declaration.noFlag === undefined) {
    return report;
  }
  const liveRun = await liveRunCheck({
    api,
    repo,
    pr: report.pr,
    head: report.head ?? "",
    link: declaration.liveRun,
  });
  return {
    ...report,
    liveRun,
    ok: report.ok && liveRun.result === "pass",
    unverified: [...(report.unverified ?? []), LIVE_RUN_UNVERIFIED],
  };
}

export async function attachLiveRun<
  T extends { pr: number; head?: string; unverified?: string[] },
>(
  api: Api,
  repo: string,
  declaration: { noFlag?: string; liveRun?: string },
  report: T,
): Promise<T & { liveRun?: Check }> {
  if (declaration.noFlag === undefined) {
    return report;
  }
  const liveRun = await liveRunCheck({
    api,
    repo,
    pr: report.pr,
    head: report.head ?? "",
    link: declaration.liveRun,
  });
  return {
    ...report,
    liveRun,
    unverified: [...(report.unverified ?? []), LIVE_RUN_UNVERIFIED],
  };
}
