import { HoldingError, secretIn } from "../holding/index.js";
import { JudgeError } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { openedBody } from "./pr-author-marker.js";

async function carriesHoldingCommit(
  { deps }: CommandContext,
  root: string,
  head: string,
): Promise<boolean> {
  const args = [
    "log",
    "--format=%H",
    "--grep=^Holding commit: ",
    `origin/main..${head}`,
  ];
  const done = await deps.runner.run("git", args, { cwd: root });
  if (done.code !== 0) {
    throw new JudgeError(
      `\`git log origin/main..${head}\` failed: ${done.stderr.trim()}. Run \`git fetch origin main\`, then rerun \`harness pr open\`.`,
    );
  }
  return done.stdout.trim() !== "";
}

async function requireCleanHoldingTexts(
  context: CommandContext,
  body: string,
): Promise<void> {
  const title = String(context.options["title"] ?? "");
  const head = String(context.options["head"] ?? "HEAD");
  const root = await context.deps.root();
  if (!(await carriesHoldingCommit(context, root, head))) {
    return;
  }
  const found = await secretIn(context.deps.runner, root, [
    { where: "The title of the pull request", text: title },
    { where: "The body of the pull request", text: body },
  ]).catch((error: unknown) => {
    throw error instanceof HoldingError ? new JudgeError(error.message) : error;
  });
  if (found !== undefined) {
    throw new JudgeError(
      `${found} Nothing was posted. Remove it, then rerun \`harness pr open\`.`,
    );
  }
}

export async function checkedOpenedBody(
  context: CommandContext,
  body: string,
  idea: string | undefined,
): Promise<string> {
  const opened = await openedBody(context, body, idea);
  await requireCleanHoldingTexts(context, opened);
  return opened;
}
