import type { CommandContext } from "../runtime/index.js";
import { checkedFiles } from "./pr-from-result-files.js";
import { requireFromResultFlag } from "./pr-from-result-flag.js";
import {
  branchAndPush,
  patternOf,
  refuseBaseOffMain,
  ticketOf,
} from "./pr-from-result-git.js";
import {
  commitResult,
  unpackIfNeeded,
  worktreeOf,
} from "./pr-from-result-kore.js";
import {
  openAndWrite,
  openablePattern,
  printAlreadyOpen,
  printStop,
  type OpenPorts,
} from "./pr-from-result-open.js";
import {
  checkedDigest,
  resultOf,
  sandboxRunOf,
} from "./pr-from-result-result.js";
import { scanOrDiscard } from "./pr-from-result-scan.js";

export interface FromResultPorts extends OpenPorts {
  repo(context: CommandContext): Promise<string>;
}

export async function runFromResult(
  context: CommandContext,
  ports: FromResultPorts,
): Promise<number> {
  const { deps } = context;
  const root = await deps.root();
  await requireFromResultFlag(deps.fs, root);
  const sandboxRun = sandboxRunOf(context.options);
  const result = await resultOf(context);
  const repo = await ports.repo(context);
  const branch = `ticket-${result.ticket}-result`;
  const worktree = worktreeOf(root, branch);
  await refuseBaseOffMain(deps.runner, root, result.base);
  if (await printAlreadyOpen(deps, root, repo, branch)) {
    return 0;
  }
  const digest = checkedDigest(result, context.options["digest"]);
  const ticket = await ticketOf(deps.runner, root, repo, result.ticket);
  checkedFiles(ticket.body, result.paths);
  const pattern = openablePattern(patternOf(ticket.body));
  await unpackIfNeeded(deps, {
    root,
    branch,
    worktree,
    file: result.file,
    digest: result.digest,
  });
  await scanOrDiscard(deps.runner, deps.fs, {
    root,
    branch,
    worktree,
    paths: result.written,
  });
  if (digest === undefined) {
    printStop(deps, worktree, result);
    return 0;
  }
  const commit = await commitResult(deps, {
    root,
    worktree,
    file: result.file,
    digest,
    title: ticket.title,
  });
  await branchAndPush(deps.runner, root, worktree, branch, commit);
  await openAndWrite(deps, ports, {
    root,
    repo,
    branch,
    worktree,
    result,
    ticket,
    pattern,
    sandboxRun,
  });
  return 0;
}
