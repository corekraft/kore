import type { Runner, RunResult } from "../runtime/index.js";
import { CommandError } from "../runtime/index.js";
import type { Judge, Judged, WindowCall } from "./guard-replay.js";

export class GuardJudgeError extends CommandError {}

export interface ReplayPaths {
  from: readonly string[];
  to: string;
}

const WORKTREE_PATH = /^(.*?)\/\.claude\/worktrees\/[^/]+(\/.*)?$/;
const RULE_TAG = /\[guard:([^\]]+)\]/;

const ruleIn = (text: string): string => RULE_TAG.exec(text)?.[1] ?? "";

export function relocate(
  path: string,
  from: readonly string[],
  to: string,
): string {
  const worktree = WORKTREE_PATH.exec(path);
  if (worktree !== null) {
    return `${to}${worktree[2] ?? ""}`;
  }
  for (const root of from) {
    if (path === root || path.startsWith(`${root}/`)) {
      return `${to}${path.slice(root.length)}`;
    }
  }
  return path;
}

export function payloadOf(
  call: WindowCall,
  paths: ReplayPaths,
): Record<string, unknown> {
  const move = (path: string) => relocate(path, paths.from, paths.to);
  const filePath = call.input["file_path"];
  const input =
    typeof filePath === "string"
      ? { ...call.input, file_path: move(filePath) }
      : call.input;
  return { tool_name: call.tool, tool_input: input, cwd: move(call.cwd) };
}

export function judgedOf(result: RunResult): Judged {
  if (result.code === 0) {
    return result.stdout.includes("additionalContext")
      ? { action: "warn", rule: ruleIn(result.stdout) }
      : { action: "allow" };
  }
  if (result.code === 2 && !result.stderr.startsWith("[hook:guard] failed")) {
    return { action: "block", rule: ruleIn(result.stderr) };
  }
  const first = result.stderr.trim().split("\n")[0] ?? "";
  throw new GuardJudgeError(`the guard exited ${result.code}: ${first}`);
}

export function judgeWith(
  runner: Runner,
  bundle: string,
  env: Record<string, string>,
  paths: ReplayPaths,
): Judge {
  return async (call) => {
    const result = await runner.run(
      process.execPath,
      [bundle, "hook", "guard"],
      {
        cwd: paths.to,
        env,
        input: JSON.stringify(payloadOf(call, paths)),
      },
    );
    return judgedOf(result);
  };
}
