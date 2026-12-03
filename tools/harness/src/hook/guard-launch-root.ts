import type { CliDeps } from "../runtime/index.js";

export async function launchRoot(
  deps: Pick<CliDeps, "env" | "runner">,
  shell: string,
): Promise<string> {
  const anchor = deps.env["CLAUDE_PROJECT_DIR"] || shell;
  const top = await deps.runner.run("git", ["rev-parse", "--show-toplevel"], {
    cwd: anchor,
  });
  const path = top.stdout.trim();
  return top.code === 0 && path !== "" ? path : anchor;
}
