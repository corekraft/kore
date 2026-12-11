import { hostname } from "node:os";
import {
  JUDGE_HOST,
  JUDGE_LABEL,
  QUEUE_FLAG,
  localFlagOn,
} from "../judge/index.js";
import type { CliDeps } from "../runtime/index.js";
import { FAILED } from "./output.js";
import type { Refusal } from "./spawn-hc-gate.js";

export async function judgeQueueRefusal(
  deps: Pick<CliDeps, "fs" | "root">,
  role: string,
): Promise<Refusal | undefined> {
  const host = hostname();
  if (role !== "judge" || host === JUDGE_HOST) {
    return undefined;
  }
  if (!(await localFlagOn(deps.fs, await deps.root(), QUEUE_FLAG))) {
    return undefined;
  }
  return {
    error: `The judge queue is on (flag \`${QUEUE_FLAG}\`), and this host is \`${host}\`, not \`${JUDGE_HOST}\`, the judge host. A judge starts only on the judge host, for a pull request that carries the label \`${JUDGE_LABEL}\`. Add the label \`${JUDGE_LABEL}\` to the pull request, and the judge host starts its judge from the queue. No session was started.`,
    code: FAILED,
  };
}
