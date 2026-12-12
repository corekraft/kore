import { readerAppToken } from "../session/index.js";
import type { Command, CommandContext, CommandHelp } from "../runtime/index.js";

const FAILED = 1;

function refuse(context: CommandContext, message: string): number {
  context.deps.stderr(
    context.json ? `${JSON.stringify({ error: message })}\n` : `${message}\n`,
  );
  return FAILED;
}

const tokenHelp: CommandHelp = {
  purpose:
    "Mints a read-only kore-reader installation token and prints it on stdout, and nothing else. The gh wrapper on the agent hosts calls it to renew the token it holds in the kernel keyring.",
  when: "When the gh wrapper needs a new reader token, or to see why it cannot mint one.",
  whenNot:
    "To keep a token. It lives one hour, and the wrapper holds it in memory only; never write it to a file.",
  flags: {},
  examples: [
    {
      command: "harness gh-reader token",
      shows: "the token on one line, or the reason it could not be minted",
    },
  ],
  exits: [
    { code: 0, meaning: "the token was printed" },
    {
      code: 1,
      meaning:
        "the token could not be minted; stderr names the identity item or the App installation to fix",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads the kore-reader items of the identity store and asks GitHub for one installation token; writes no file and changes nothing on GitHub.",
  },
  seeAlso: [],
};

const tokenCommand: Command = {
  summary: "mint a read-only kore-reader token and print it on stdout",
  help: tokenHelp,
  async run(context) {
    const minted = await readerAppToken(context.deps);
    if ("error" in minted) {
      return refuse(context, minted.error);
    }
    context.deps.stdout(`${minted.token}\n`);
    return 0;
  },
};

export const ghReaderCommands: Record<string, Command> = {
  token: tokenCommand,
};
