import type { CommandHelp } from "../runtime/index.js";

export const publishHelp: CommandHelp = {
  purpose:
    "Builds the cockpit snapshot of each registered service that has a plan, from the plan file the plan catalog names, and prints it as one JSON document. Only the plan block is built: each service's ideas, features and uptime are empty, and changes is empty, because this run reads no GitHub issue, no flag and no uptime log. Before it prints, it runs the redaction check and the snapshot contract check, and it prints nothing when either one refuses.",
  when: "To see the plan block that the cockpit would show for each service, before anything posts to Undercurrent.",
  whenNot:
    "To post a snapshot by hand. The post runs in a workflow, and it stays off until COCKPIT_PUBLISH is 1.",
  flags: {
    "dry-run":
      "Prints the snapshot to stdout and posts nothing. The run makes no network call and reads no credential.",
  },
  examples: [
    {
      command: "harness cockpit publish --dry-run",
      shows:
        "one JSON snapshot whose plans list holds the plan block of each service that has a plan",
    },
  ],
  exits: [
    {
      code: 0,
      meaning: "the snapshot is printed as one JSON document",
    },
    {
      code: 1,
      meaning:
        "--dry-run is missing, a plan holds a token, a key or a private path, a plan has no Purpose section, or the snapshot fails the contract; the reason is printed to stderr and nothing is printed to stdout",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "Reads the service records, the plan catalog and the plan files it names. It writes no file, makes no network call and reads no credential.",
  },
  seeAlso: ["plan active"],
};
