import type { CommandHelp } from "../runtime/index.js";

export const mainRedHelp: CommandHelp = {
  purpose:
    "Reads whether main is red. Main is red while a push run of check.yml on main has ended with a conclusion other than success, is still running as a rerun, or is unreadable, and no clear answers it. A first attempt that is still running is not red. The clears are: a rerun that passed; a merged pull request whose body has a Repairs line that names the failed run and whose full run passed on its head; and a full run dispatched on main, at or after the failed commit, that passed. A later green push run clears nothing. It reads the newest page of push runs through gh, and prints each red run with its commit, its link, its id and the fixes. It exits 1 while main stays red, or while the red state cannot be read. It changes nothing.",
  when: "Before an admin merge, and when harness judge merge refuses a pull request for a red main, to see which run is red and how to clear it.",
  whenNot:
    "To read a workflow other than check.yml, or a push run of a branch other than main.",
  flags: {
    repo: "The owner/name of the repository whose main is read, such as corekraft/kore; without it, the main checkout's origin repository is read.",
  },
  examples: [
    {
      command: "harness main-red status",
      shows:
        "main is green: no push run of check.yml on main is red, and the command exits 0",
    },
    {
      command: "harness main-red status --json",
      shows:
        "one JSON object: red (true or false) and runs, each with its id, commit, url and reason",
    },
  ],
  exits: [
    { code: 0, meaning: "main is green" },
    {
      code: 1,
      meaning:
        "main is red, or its red state cannot be read; the output names each red run or the read error",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads the push runs of check.yml on main, the merged pull requests of main and their full runs through gh; writes nothing",
  },
  seeAlso: ["judge merge"],
};
