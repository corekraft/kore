import {
  commitResult,
  readNamed,
  unpackResult,
} from "../ticket-result/result.js";
import type { CommandContext } from "./context.js";
import { stringFlag } from "./flags.js";
import { print } from "./output.js";

export async function ticketResultCommand(
  context: CommandContext,
): Promise<number> {
  const { action, parsed, runner } = context;
  const [first, second, third] = parsed.positional;
  if (action === "unpack") {
    if (first === undefined || second === undefined || third === undefined) {
      throw new Error(
        "kore ticket-result unpack needs a result file, a repository and a worktree. Usage: kore ticket-result unpack <result.json> <repository> <worktree>",
      );
    }
    const answer = await unpackResult(first, second, third, runner);
    const named = await readNamed(first);
    print({ ...answer, named }, true);
    return 0;
  }
  if (action === "commit") {
    const digest = stringFlag(parsed, "digest");
    const message = stringFlag(parsed, "message");
    if (
      first === undefined ||
      second === undefined ||
      digest === undefined ||
      message === undefined
    ) {
      throw new Error(
        "kore ticket-result commit needs a result file, a worktree, --digest <sha256 hex> and --message <subject>. Usage: kore ticket-result commit <result.json> <worktree> --digest <hex> --message <subject>",
      );
    }
    const commit = await commitResult(first, second, digest, message, runner);
    print({ commit }, true);
    return 0;
  }
  throw new Error(
    `kore ticket-result has two actions, unpack and commit, and got ${action ?? "none"}. Usage: kore ticket-result unpack|commit ...`,
  );
}
