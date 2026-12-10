import { DEFAULT_REPOSITORY, type Runner } from "../runtime/index.js";
import { JUDGE_APP } from "./allowlist.js";
import type { PathGetter } from "./github-facts.js";
import { judgeHost } from "./shadow-judge.js";
import { appendShadowLine, type ShadowLine } from "./shadow-record.js";
import { readStopSwitch } from "./stop-switch.js";

export interface ShadowPaths {
  applied: string;
  record: string;
  clone: string;
}

export interface ShadowInput {
  runner: Runner;
  get: PathGetter;
  now: () => Date;
  installed: string | null;
  paths: ShadowPaths;
}

export async function runShadow(input: ShadowInput): Promise<string> {
  const stopSwitch = await readStopSwitch(input.get, DEFAULT_REPOSITORY);
  const start = {
    time: input.now().toISOString(),
    installed: input.installed,
    stopSwitch,
  };
  const line: ShadowLine =
    stopSwitch === "clear"
      ? {
          ...start,
          ...(await judgeHost({
            runner: input.runner,
            source: { get: input.get, repo: DEFAULT_REPOSITORY },
            judge: JUDGE_APP,
            paths: { applied: input.paths.applied, clone: input.paths.clone },
          })),
        }
      : {
          ...start,
          applied: null,
          head: null,
          verdict: "stopped",
          reasons: [],
          held: [],
          heldCount: 0,
          apply: [],
        };
  return appendShadowLine(input.paths.record, line);
}
