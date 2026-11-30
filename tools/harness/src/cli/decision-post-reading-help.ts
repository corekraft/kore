// The help record of `decision post-reading` (#2259). It sits beside the command file, which attaches it.
import type { CommandHelp } from "../runtime/index.js";

export const postReadingHelp: CommandHelp = {
  purpose:
    "Posts one reading on a decision's issue. The reading is read from stdin and posted as one sender-lined comment on the issue named by --issue, with a model marker that names the writing session and its model. The sender line and the model come from the spawn environment (KORE_ROLE, KORE_AGENT and KORE_MODEL), never from the text, and a sender line typed into the reading is dropped.",
  when: "When a researcher has read an owner's reply on a decision and must put its reading on the decision's issue, so the reading is on record under the session and model that wrote it.",
  whenNot:
    "When the session was not spawned with harness session spawn, so it has no recorded role, name or model: post from a spawned session, since the reading could not name who wrote it. A reading is refused, with nothing posted, when it is empty or carries a guardrail approval line.",
  flags: {
    issue:
      "The decision's issue number, such as 2259. The reading is posted as a comment on that issue. Required.",
  },
  examples: [
    {
      command: "harness decision post-reading --issue 2259 < reading.md",
      shows:
        "the reading read from reading.md is posted on issue #2259, and the line Posted reading on issue #2259: <URL> prints, with the comment's URL",
    },
    {
      command: "harness decision post-reading --issue 2259 --json < reading.md",
      shows: 'the posted comment as one object, {"number":2259,"url":"<URL>"}',
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the reading is posted; its issue number and URL are printed, or the one object under --json",
    },
    {
      code: 1,
      meaning:
        "refused with nothing posted: the reading is empty, the body carries a guardrail approval line, the session has no role, name or recorded model, or the model is not a model name; or GitHub fails to post the comment",
    },
    {
      code: 2,
      meaning:
        "--issue is missing or is not an issue number, so nothing is read or posted",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "Posts one comment on the issue through gh and writes nothing else: no ledger event is recorded and no label or issue state changes.",
  },
  seeAlso: ["decision post"],
};
