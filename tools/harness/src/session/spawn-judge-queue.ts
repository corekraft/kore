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

const NO_SESSION = "No session was started.";

function missingDefaults(path: string): Refusal {
  return {
    error: `The judge queue is on (flag \`${QUEUE_FLAG}\`), but ${path} does not exist, so the judge host name is unknown. Restore the file from the repository, then spawn again. ${NO_SESSION}`,
    code: FAILED,
  };
}

function isMissingFile(error: unknown): boolean {
  return (
    error instanceof Error && (error as NodeJS.ErrnoException).code === "ENOENT"
  );
}

async function judgeHostName(
  fs: CliDeps["fs"],
  path: string,
): Promise<string | undefined> {
  return judgeHostOf(await fs.readFile(path));
}

export async function judgeQueueRefusal(
  deps: Pick<CliDeps, "fs" | "root">,
  role: string,
): Promise<Refusal | undefined> {
  if (role !== "judge") {
    return undefined;
  }
  const root = await deps.root();
  if (!(await localFlagOn(deps.fs, root, "judge-queue"))) {
    return undefined;
  }
  const path = join(root, JUDGE_DEFAULTS_PATH);
  let judgeHost: string | undefined;
  try {
    judgeHost = await judgeHostName(deps.fs, path);
  } catch (error) {
    if (isMissingFile(error)) {
      return missingDefaults(JUDGE_DEFAULTS_PATH);
    }
    throw error;
  }
  if (judgeHost === undefined) {
    return {
      error: `The judge queue is on (flag \`${QUEUE_FLAG}\`), but ${JUDGE_DEFAULTS_PATH} gives no judge_name, so the judge host name is unknown. Add judge_name to that file, then spawn again. ${NO_SESSION}`,
      code: FAILED,
    };
  }
  const host = hostname();
  if (host === judgeHost) {
    return undefined;
  }
  return {
    error: `The judge queue is on (flag \`${QUEUE_FLAG}\`), and this host is \`${host}\`, not \`${judgeHost}\`, the judge host. A judge starts only on the judge host, for a pull request that carries the label \`${JUDGE_LABEL}\`. Add the label \`${JUDGE_LABEL}\` to the pull request, and the judge host starts its judge from the queue. ${NO_SESSION}`,
    code: FAILED,
  };
}
