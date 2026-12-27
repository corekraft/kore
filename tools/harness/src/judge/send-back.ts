import type { PrView } from "./checks.js";
import type { AuthorTrust } from "../marker-author/index.js";
import { withoutSender } from "../sender/index.js";
import { trustedPrComments, type AuthoredBody } from "./trusted-comments.js";

const PREFIX = "Sent back by the judge: ";

export const sendBackBody = (reason: string, head: string): string =>
  `${PREFIX}${reason}\n\nhead ${head}`;

export const hasSentBack = (
  view: {
    readonly comments: readonly AuthoredBody[];
    readonly headSha: string;
  },
  reason: string,
  trust: AuthorTrust | undefined,
): boolean =>
  trustedPrComments(view.comments, trust).some(
    (c) => withoutSender(c.body) === sendBackBody(reason, view.headSha),
  );

export const sentBackAt = (
  view: PrView,
  reason: string,
  trust: AuthorTrust | undefined,
): string | undefined =>
  trustedPrComments(view.comments, trust)
    .filter((c) => withoutSender(c.body) === sendBackBody(reason, view.headSha))
    .map((c) => c.createdAt)
    .sort()
    .at(-1);

const isSendBackForm = (body: string): boolean =>
  withoutSender(body).startsWith(PREFIX);

export function ignoredSendBackLine(
  comments: readonly AuthoredBody[],
  trust: AuthorTrust | undefined,
  pr: number,
): string | undefined {
  if (trust === undefined) {
    return undefined;
  }
  const shaped = comments.filter((c) => isSendBackForm(c.body));
  const kept = trustedPrComments(comments, trust).filter((c) =>
    isSendBackForm(c.body),
  );
  const left = shaped.length - kept.length;
  if (left === 0) {
    return undefined;
  }
  return left === 1
    ? `Left out 1 comment on PR #${pr} that starts like a send-back, because its author is not trusted (marker-known-authors).`
    : `Left out ${left} comments on PR #${pr} that start like a send-back, because their authors are not trusted (marker-known-authors).`;
}

const HEAD_LINE = /\n\nhead [0-9a-f]{7,40}\s*$/;
const HEAD_NAMED = /\n\nhead ([0-9a-f]{7,40})\s*$/;

export const sendBackReason = (body: string): string | undefined =>
  body.startsWith(PREFIX)
    ? body.slice(PREFIX.length).replace(HEAD_LINE, "")
    : undefined;

export const sendBackHead = (body: string): string | undefined =>
  body.startsWith(PREFIX) ? HEAD_NAMED.exec(body)?.[1] : undefined;
