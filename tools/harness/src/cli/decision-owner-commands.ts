// The owner-facing `decision` commands (ADR 0120): `ask` posts a reserved question to the owner's
// queue, `post` files a decision brief (ADR 0191), `two-way-digest` lists what settled without
// asking (plan 18, #2261), `answer` closes a decision on the owner's approve or option reply
// (plan 18, #2256), and `inbox` writes the open decisions and the digest into #1923 (plan 18, #2262).
// The decision group merges them in one place. `decision digest` was removed (#1787).
import type { Command } from "../runtime/index.js";
import { askCommands } from "./decision-ask-commands.js";
import { decisionAnswerCommands } from "./decision-answer-commands.js";
import { decisionApproveAllCommands } from "./decision-approve-all-commands.js";
import { decisionDefaultCommands } from "./decision-default-commands.js";
import { decisionInboxCommands } from "./decision-inbox-commands.js";
import { postGroupCommands } from "./decision-post-reading.js";
import { twoWayDigestCommands } from "./decision-two-way-digest-commands.js";

/** The answer, ask, inbox, post (with post-reading) and two-way-digest commands, merged into the `decision` group. */
export const ownerCommands: Record<string, Command> = {
  ...decisionAnswerCommands,
  ...decisionApproveAllCommands,
  ...decisionDefaultCommands,
  ...askCommands,
  ...decisionInboxCommands,
  ...postGroupCommands,
  ...twoWayDigestCommands,
};
