import type { CommandHelp } from "../runtime/index.js";

/** The help record of `plan ranking-record`; the command reads it from here, so the usage text and the code stay in step. */
export const rankingRecordHelp: CommandHelp = {
  purpose:
    "Reads the owner's reply to the ranking item that plan ranking-ask posted on the owner-items issue (#1923), and writes the ranking file from it, through the schema check. The reply is the owner's newest untagged comment after the item, before the next tagged comment. approve keeps the pre-filled values; lines of the form - <name>: value <N>, normal|urgent set the entries they name. The file is written only from that untagged reply: silence, a tagged reply or an agent's reply writes nothing.",
  when: "After the owner has answered the ranking item with approve, or with value lines, and the ranking file the item was posted from is the one to record.",
  whenNot:
    "Not before the owner has replied: with no reply the command writes nothing and says so. Not to change the ranking item: the command never edits it, and posts at most one refusal comment per invalid reply.",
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
        "the ranking file is missing or invalid, no ranking item is on the owner-items issue, more than one ranking item is on it (so a reply cannot be tied to one), the owner's reply sets no ranking (its problems are named), the schema check refused the result, or gh could not read the issue; stderr names the cause and the fix, and nothing was written",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "writes docs/domains/ranking.yaml in the checkout, only when the owner's untagged reply sets a valid ranking. When the reply is invalid, posts one signed refusal comment on the ranking item (#1923), keyed on the reply's comment id, that names each problem and quotes the reply; a rerun for the same reply posts nothing new, and nothing is written. It reads the ranking file and the owner-items issue's comments with gh. It records no ledger event. The next step after a write is to commit docs/domains/ranking.yaml in a worktree and open it with harness pr open.",
  },
  seeAlso: ["plan ranking-ask", "plan graph-check"],
};
