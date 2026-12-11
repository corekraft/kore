import { hostname } from "node:os";
import { join } from "node:path";
import {
  JUDGE_DEFAULTS_PATH,
  JUDGE_LABEL,
  QUEUE_FLAG,
  judgeHostOf,
  localFlagOn,
} from "../judge/index.js";
import type { CliDeps } from "../runtime/index.js";
import { FAILED } from "./output.js";
import type { Refusal } from "./spawn-hc-gate.js";

async function judgeHostName(
  fs: CliDeps["fs"],
  root: string,
): Promise<string | undefined> {
  try {
    return judgeHostOf(await fs.readFile(join(root, JUDGE_DEFAULTS_PATH)));
  } catch {
    return undefined;
  }
}

export async function judgeQueueRefusal(
  deps: Pick<CliDeps, "fs" | "root">,
  role: string,
): Promise<Refusal | undefined> {
  if (role !== "judge") {
    return undefined;
  }
  const root = await deps.root();
  if (!(await localFlagOn(deps.fs, root, QUEUE_FLAG))) {
    return undefined;
  }
  const judgeHost = await judgeHostName(deps.fs, root);
  if (judgeHost === undefined) {
    return {
      error: `The judge queue is on (flag \`${QUEUE_FLAG}\`), but the judge host name cannot be read: ${JUDGE_DEFAULTS_PATH} must give a judge_name. Add it there, then spawn again. No session was started.`,
      code: FAILED,
    };
  }
  const host = hostname();
  if (host === judgeHost) {
    return undefined;
  }
  return {
    error: `The judge queue is on (flag \`${QUEUE_FLAG}\`), and this host is \`${host}\`, not \`${judgeHost}\`, the judge host. A judge starts only on the judge host, for a pull request that carries the label \`${JUDGE_LABEL}\`. Add the label \`${JUDGE_LABEL}\` to the pull request, and the judge host starts its judge from the queue. No session was started.`,
    code: FAILED,
  };
}
