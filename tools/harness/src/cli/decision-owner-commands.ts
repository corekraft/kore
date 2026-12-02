import type { Command } from "../runtime/index.js";
import { askCommands } from "./decision-ask-commands.js";
import { decisionAnswerCommands } from "./decision-answer-commands.js";
import { decisionApproveAllCommands } from "./decision-approve-all-commands.js";
import { decisionDefaultCommands } from "./decision-default-commands.js";
import { decisionInboxCommands } from "./decision-inbox-commands.js";
import { postCommands } from "./decision-post-commands.js";
import { twoWayDigestCommands } from "./decision-two-way-digest-commands.js";

export const ownerCommands: Record<string, Command> = {
  ...decisionAnswerCommands,
  ...decisionApproveAllCommands,
  ...decisionDefaultCommands,
  ...askCommands,
  ...decisionInboxCommands,
  ...postCommands,
  ...twoWayDigestCommands,
};
