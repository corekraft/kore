import type { CommandHelp } from "../runtime/index.js";

/** The help record of `plan ranking-ask`; the command reads it from here, so the usage text and the code stay in step. */
export const rankingAskHelp: CommandHelp = {
  purpose:
    "Posts the product ranking to the owner as one decision item on the owner-items issue (#1923), in the shape of that issue's other items. The item lists each cross-domain product's value and time-criticality from the ranking file, pre-fills the capabilities from their product, asks for an untagged approve, and says it never defaults on silence and that bd priority applies until answered. A rerun updates the item it posted instead of posting another.",
  when: "When the owner's ranking of the cross-domain products is ready to put to the owner, as the ranking file holds it, and the owner has not answered it yet.",
  whenNot:
    "Not to record the owner's answer: the ranking file is written only from the owner's reply, never by this command. Not to ask about a ranking that is not written yet: a missing or invalid ranking file is refused with the fix named.",
  flags: {
    ranking:
      "The ranking file to put to the owner, in JSON-compatible YAML with a products map and a capabilities map, as docs/domains/ranking.yaml holds it. Each product has a value (1, 2, 3, 5, 8 or 13) and a timeCriticality (normal or urgent). A relative path is read from the working directory. Required.",
  },
  examples: [
    {
      command: "harness plan ranking-ask --ranking ranking-proposal.yaml",
      shows:
        "Posted the ranking item on #1923 with its URL; a rerun prints Updated instead and changes that one item",
    },
    {
      command:
        "harness plan ranking-ask --ranking ranking-proposal.yaml --json",
      shows:
        "one JSON object with the action (posted or updated), the issue (1923) and the URL",
    },
  ],
  exits: [
    {
      code: 0,
      meaning: "the item was posted, or the item it posted before was updated",
    },
    {
      code: 1,
      meaning:
        "the ranking file is missing or invalid, the item cannot be signed, more than one item already exists, or gh could not read or write the owner-items issue; stderr names the cause and the fix, and nothing was changed",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "posts or updates one comment on the owner-items issue (#1923) with gh, after reading the repository name and the issue's comments with gh. It reads the ranking file and writes no file and records no ledger event.",
  },
  seeAlso: ["plan graph-check"],
};
