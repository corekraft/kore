// The owner-facing `decision` commands (ADR 0120): `ask` posts a reserved question to the owner's
// queue, `post` files a decision brief (ADR 0191), and `two-way-digest` lists what settled without
// asking (plan 18, #2261). The decision group merges them in one place. `decision digest` was removed (#1787).
import type { Command } from "../runtime/index.js";
import { askCommands } from "./decision-ask-commands.js";
import { postCommands } from "./decision-post-commands.js";
import { twoWayDigestCommands } from "./decision-two-way-digest-commands.js";

/** The ask, post and two-way-digest commands, merged into the `decision` group. */
export const ownerCommands: Record<string, Command> = {
  ...askCommands,
  ...postCommands,
  ...twoWayDigestCommands,
};
