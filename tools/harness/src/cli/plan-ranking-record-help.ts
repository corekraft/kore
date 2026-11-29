import type { CommandHelp } from "../runtime/index.js";

/** The help record of `plan ranking-record`; the command reads it from here, so the usage text and the code stay in step. */
export const rankingRecordHelp: CommandHelp = {
  purpose:
    "Reads the owner's reply to the ranking item that plan ranking-ask posted on the owner-items issue (#1923), and writes the ranking file from it, through the schema check. The reply is the owner's newest untagged comment after the item, before the next tagged comment. approve keeps the pre-filled values; lines of the form - <name>: value <N>, normal|urgent set the entries they name. The file is written only from that untagged reply: silence, a tagged reply or an agent's reply writes nothing.",
  when: "After the owner has answered the ranking item with approve, or with value lines, and the ranking file the item was posted from is the one to record.",
  whenNot:
    "Not before the owner has replied: with no reply the command writes nothing and says so. Not to post or change the ranking item: this command only reads the issue, and writes the ranking file in the checkout.",
  flags: {
    ranking:
      "The ranking file the ranking item was posted from, in JSON-compatible YAML with a products map and a capabilities map. The reply's values are applied to the entries of this file in memory; the command writes docs/domains/ranking.yaml in the checkout and leaves this file unchanged. A relative path is read from the working directory. Required.",
  },
  examples: [
    {
      command: "harness plan ranking-record --ranking ranking-proposal.yaml",
      shows:
        "Wrote the ranking to docs/domains/ranking.yaml from the owner's reply, or said that the owner has not replied and nothing was written",
    },
    {
      command:
        "harness plan ranking-record --ranking ranking-proposal.yaml --json",
      shows:
        "one JSON object with the action (written or none), the issue (1923) and, when written, the path",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the ranking file was written from the owner's reply, or the owner has not replied and nothing was written",
    },
    {
      code: 1,
      meaning:
        "the ranking file is missing or invalid, no ranking item is on the owner-items issue, the owner's reply sets no ranking (its problems are named), the schema check refused the result, or gh could not read the issue; stderr names the cause and the fix, and nothing was written",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "writes docs/domains/ranking.yaml in the checkout, only when the owner's untagged reply sets a valid ranking. It reads the ranking file and the owner-items issue's comments with gh, read-only. It posts nothing to GitHub and records no ledger event; the PR that carries the file is opened with harness pr open.",
  },
  seeAlso: ["plan ranking-ask", "plan graph-check"],
};
