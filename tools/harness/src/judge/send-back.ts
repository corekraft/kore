import type { PrView } from "./checks.js";
import { withoutSender } from "../sender/index.js";

const PREFIX = "Sent back by the judge: ";

export const sendBackBody = (reason: string, head: string): string =>
  `${PREFIX}${reason}\n\nhead ${head}`;

export const hasSentBack = (
  view: {
    readonly comments: readonly { readonly body: string }[];
    readonly headSha: string;
  },
  reason: string,
): boolean =>
  view.comments.some(
    (c) => withoutSender(c.body) === sendBackBody(reason, view.headSha),
  );

export const sentBackAt = (view: PrView, reason: string): string | undefined =>
  view.comments
    .filter((c) => withoutSender(c.body) === sendBackBody(reason, view.headSha))
    .map((c) => c.createdAt)
    .sort()
    .at(-1);

const HEAD_LINE = /\n\nhead [0-9a-f]{7,40}\s*$/;
const HEAD_NAMED = /\n\nhead ([0-9a-f]{7,40})\s*$/;

export const sendBackReason = (body: string): string | undefined =>
  body.startsWith(PREFIX)
    ? body.slice(PREFIX.length).replace(HEAD_LINE, "")
    : undefined;

export const sendBackHead = (body: string): string | undefined =>
  body.startsWith(PREFIX) ? HEAD_NAMED.exec(body)?.[1] : undefined;
