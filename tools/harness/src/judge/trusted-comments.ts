import {
  markerAuthorsOn,
  ownerTrustOf,
  trustedAuthor,
  type AuthorTrust,
} from "../marker-author/index.js";
import type { FileSystem } from "../runtime/index.js";
import { JudgeError } from "./errors.js";

export interface AuthoredBody {
  readonly body: string;
  readonly author?: string | undefined;
  readonly type?: string | undefined;
}

function shapeError(comments: readonly AuthoredBody[]): string | undefined {
  if (comments.length === 0) {
    return undefined;
  }
  if (comments.every((c) => c.author === undefined)) {
    return "the comments carry no author field";
  }
  const withAccount = comments.filter((c) => c.author);
  if (
    withAccount.length > 0 &&
    withAccount.every((c) => c.type === undefined)
  ) {
    return "the comments carry no type field";
  }
  return undefined;
}

export function trustedPrComments<T extends AuthoredBody>(
  comments: readonly T[],
  trust: AuthorTrust | undefined,
): readonly T[] {
  if (trust === undefined) {
    return comments;
  }
  const shape = shapeError(comments);
  if (shape !== undefined) {
    throw new JudgeError(
      `gh read the comments, but ${shape}, so no comment's author can be checked. Check \`gh auth status\`, then rerun.`,
    );
  }
  return comments.filter((c) =>
    trustedAuthor({ login: c.author ?? "", type: c.type ?? "" }, trust.owner),
  );
}

export type JudgeTrust = AuthorTrust | undefined;

export async function trustOf(
  fs: FileSystem,
  root: string,
): Promise<JudgeTrust> {
  const read = await ownerTrustOf(fs, root, await markerAuthorsOn(fs, root));
  if ("error" in read) {
    throw new JudgeError(read.error);
  }
  return read.value;
}
