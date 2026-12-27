import {
  markerAuthorsOn,
  ownerTrustOf,
  trustedAuthor,
  type AuthorTrust,
} from "../marker-author/index.js";
import { withoutSender } from "../sender/index.js";
import type { FileSystem } from "../runtime/index.js";
import { JudgeError } from "./errors.js";
import { VERDICT_LINE } from "./review-verdict.js";

export interface AuthoredBody {
  readonly body: string;
  readonly author?: string | undefined;
  readonly type?: string | undefined;
}

function shapeError(comments: readonly AuthoredBody[]): string | undefined {
  if (comments.length === 0) {
    return undefined;
  }
  if (comments.some((c) => c.author === undefined)) {
    return "the comments carry no author field";
  }
  const withAccount = comments.filter((c) => c.author);
  if (withAccount.some((c) => c.type === undefined)) {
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

const isVerdict = (c: AuthoredBody): boolean =>
  VERDICT_LINE.test(withoutSender(c.body));

export function ignoredVerdictLine(
  comments: readonly AuthoredBody[],
  trust: AuthorTrust | undefined,
  pr: number,
): string | undefined {
  if (trust === undefined) {
    return undefined;
  }
  const left =
    comments.filter(isVerdict).length -
    trustedPrComments(comments, trust).filter(isVerdict).length;
  if (left === 0) {
    return undefined;
  }
  return left === 1
    ? `Left out 1 comment on PR #${pr} that holds a verdict, because its author is not trusted (marker-known-authors).`
    : `Left out ${left} comments on PR #${pr} that hold a verdict, because their authors are not trusted (marker-known-authors).`;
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
