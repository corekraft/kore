import { userInfo } from "node:os";
import {
  evaluate,
  guardContext,
  launchRoot,
  type GuardCall,
} from "../hook/index.js";
import {
  canonicalPath,
  lockFolderOf,
  runUnderLock,
  takeHeavyLock,
  type Judgement,
  type LockOutcome,
  type LockRequest,
} from "../heavy/index.js";
import type { Command } from "../runtime/index.js";
import { runHelp } from "./heavy-help.js";

export interface HeavySeams {
  accountHome: () => string;
  takeLock: (request: LockRequest) => Promise<LockOutcome>;
  canonical: (path: string) => string;
}

export const accountHome = (): string => userInfo().homedir;

export function heavyRunCommand(seams: HeavySeams): Command {
  return {
    summary:
      "run a command under the shared heavy lock, after the guard check a direct call gets",
    passthrough: true,
    help: runHelp,
    async run({ deps, passthrough }) {
      const root = await launchRoot(deps, deps.cwd);
      const call: GuardCall = { cwd: deps.cwd };
      const { context } = await guardContext(deps, root, call);
      return await runUnderLock(passthrough ?? [], {
        env: deps.env,
        root,
        cwd: deps.cwd,
        lockFolder: lockFolderOf(seams.accountHome()),
        judge: async (command): Promise<Judgement> => {
          const verdict = await evaluate(
            {
              tool_name: "Bash",
              tool_input: { command },
              agent_type: "writer",
            },
            context,
          );
          return verdict.action === "allow"
            ? { action: "allow", message: "" }
            : { action: verdict.action, message: verdict.message };
        },
        canonical: seams.canonical,
        takeLock: seams.takeLock,
        stderr: (text) => deps.stderr(text),
      });
    },
  };
}

export const heavyRun = heavyRunCommand({
  accountHome,
  takeLock: takeHeavyLock,
  canonical: canonicalPath,
});
