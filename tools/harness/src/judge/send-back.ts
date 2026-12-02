import type { PrView } from "./checks.js";
import { withoutSender } from "../sender/index.js";

const PREFIX = "Sent back by the judge: ";

/** The PR comment that carries a send-back, naming the head commit it is about. */
export const sendBackBody = (reason: string, head: string): string =>
  `${PREFIX}${reason}\n\nhead ${head}`;

/**
 * Whether the PR already carries this reason as a send-back for its current head, so a rerun posts
 * nothing. A comment's sender line is read past, so a send-back written before sender lines still counts.
 */
export const hasSentBack = (view: PrView, reason: string): boolean =>
  view.comments.some(
    (c) => withoutSender(c.body) === sendBackBody(reason, view.headSha),
  );

/** The head line a send-back body ends with, which `sendBackReason` cuts off. */
const HEAD_LINE = /\n\nhead [0-9a-f]{7,40}\s*$/;

/** The reason a send-back comment carries, without its prefix and head line; undefined for any other comment. */
export const sendBackReason = (body: string): string | undefined =>
  body.startsWith(PREFIX)
    ? body.slice(PREFIX.length).replace(HEAD_LINE, "")
    : undefined;
