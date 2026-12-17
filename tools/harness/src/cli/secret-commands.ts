import { resolve } from "node:path";
import { secretLineMessage, secretLines } from "../evidence/index.js";
import type { Command, CommandHelp } from "../runtime/index.js";

const USAGE = 2;

const scanHelp: CommandHelp = {
  purpose:
    "Scans a ledger file or an evidence file for secret values, with the scanner that pr evidence runs, and reports each one by file and line. It never prints the value. It runs in audit mode: it reports and refuses nothing, so it changes no write and blocks no publish.",
  when: "On a ledger file or an evidence file, to find a secret value that reached the record before it is shared.",
  whenNot:
    "To scan a commit: the secret scan of a pull request already checks its commits.",
  flags: {},
  operand: "The file to scan, relative to the working directory.",
  examples: [
    {
      command: "harness secret scan .kore/state/ledger.jsonl",
      shows:
        "each secret value the scanner flags, as file and line, with the value not shown",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the scan ran; any finding is reported on stderr, and audit mode refuses nothing",
    },
    { code: 2, meaning: "a usage error: no file was named" },
  ],
  effects: { kind: "read-only", detail: "reads the file and runs the scanner" },
  seeAlso: ["ste check"],
};

const scan: Command = {
  summary:
    "report each secret value in a ledger or evidence file by file and line, in audit mode",
  operand: "file",
  help: scanHelp,
  async run({ deps, operand }) {
    if (operand === undefined) {
      deps.stderr(
        "No file to scan. Name the ledger or evidence file, for example harness secret scan .kore/state/ledger.jsonl.\n",
      );
      return USAGE;
    }
    const text = await deps.fs.readFile(resolve(deps.cwd, operand));
    const found = await secretLines(
      operand,
      text,
      deps.runner,
      await deps.root(),
    );
    for (const item of found) {
      deps.stderr(`${secretLineMessage(item)}\n`);
    }
    return 0;
  },
};

export const secretCommands: Record<string, Command> = { scan };
