import { join } from "node:path";
import { JudgeError, KORE_CLI } from "../judge/index.js";
import type { CliDeps, FileSystem } from "../runtime/index.js";
import { said } from "./pr-from-result-text.js";

export const worktreeOf = (root: string, branch: string): string =>
  join(root, ".claude", "worktrees", branch);

export const recordOf = (root: string, branch: string): string =>
  join(root, ".kore", "from-result", branch);

export const hooksOff = (): Record<string, string> => ({
  ...(process.env as Record<string, string>),
  GIT_CONFIG_COUNT: "1",
  GIT_CONFIG_KEY_0: "core.hooksPath",
  GIT_CONFIG_VALUE_0: "/dev/null",
});

export interface UnpackInput {
  root: string;
  branch: string;
  worktree: string;
  file: string;
  digest: string;
}

export async function unpackIfNeeded(
  deps: CliDeps,
  input: UnpackInput,
): Promise<void> {
  const { root, branch, worktree, file, digest } = input;
  const record = recordOf(root, branch);
  if (await deps.fs.exists(worktree)) {
    if ((await recordedDigest(deps.fs, record)) === digest) {
      return;
    }
    throw new JudgeError(
      `The worktree folder ${worktree} has no record of a complete unpack of digest ${digest}, so nothing was unpacked, committed or pushed; look at the folder, remove it with git worktree remove --force ${worktree}, then rerun.`,
    );
  }
  await deps.fs.remove(record);
  await koreRun(deps, root, ["unpack", file, root, worktree], "unpack");
  await deps.fs.writeFile(record, digest);
}

async function recordedDigest(
  fs: FileSystem,
  record: string,
): Promise<string | undefined> {
  if (!(await fs.exists(record))) {
    return undefined;
  }
  return (await fs.readFile(record)).trim();
}

export interface CommitInput {
  root: string;
  worktree: string;
  file: string;
  digest: string;
  title: string;
}

const CLAUDE_WRITER = "Co-Authored-By: Claude <noreply@anthropic.com>";

export async function commitResult(
  deps: CliDeps,
  input: CommitInput,
): Promise<string> {
  const { root, worktree, file, digest, title } = input;
  const message = `${title}\n\n${CLAUDE_WRITER}`;
  const stdout = await koreRun(
    deps,
    root,
    ["commit", file, worktree, "--digest", digest, "--message", message],
    "commit",
  );
  const commit = parsed(stdout)?.commit;
  if (typeof commit !== "string") {
    throw new JudgeError(
      "kore ticket-result commit printed no commit id, so nothing was pushed; check the worktree with git -C <worktree> log -1, then rerun.",
    );
  }
  return commit;
}

async function koreRun(
  deps: CliDeps,
  root: string,
  args: string[],
  action: string,
): Promise<string> {
  const cli = join(root, KORE_CLI);
  if (!(await deps.fs.exists(cli))) {
    throw new JudgeError(
      `The kore CLI is not built at ${KORE_CLI}, so the result cannot be ${action === "unpack" ? "unpacked" : "committed"}; run npm --prefix tools/kore run build, then rerun.`,
    );
  }
  const done = await deps.runner.run("node", [cli, "ticket-result", ...args], {
    cwd: root,
    env: hooksOff(),
  });
  if (done.code !== 0) {
    throw new JudgeError(
      `kore ticket-result ${action} failed with ${said(done.stderr)}, so nothing was ${action === "unpack" ? "unpacked" : "committed"}; fix the reason, then rerun.`,
    );
  }
  return done.stdout;
}

function parsed(stdout: string): { commit?: unknown } | undefined {
  try {
    return JSON.parse(stdout) as { commit?: unknown };
  } catch {
    return undefined;
  }
}
