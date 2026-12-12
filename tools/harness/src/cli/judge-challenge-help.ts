import type { CommandHelp } from "../runtime/index.js";

export const challengeHelp: CommandHelp = {
  purpose:
    "Posts a challenger's verdict on a self-change: an activation or a change under the judge while light-path is on, or a PR whose Idea line names a harness idea while loop-self-change is on. The comment names the challenger's session and model, from the spawn environment, the PR's current head, and the author models it covers: every writer model of the change except the challenger's own. The writers are the author lines in the body and the Claude trailers of every commit. The command refuses a challenger session that wrote part of the change, a challenger whose model differs from no writer model, and a change whose writers cannot be counted. Each writer model needs an agreeing verdict from a challenger on another model, and one verdict may cover several writer models. While the light-path flag is on in the local overlay, the judge's precheck reports checks.lightChallenge for an activation or a change under the judge, which passes only when each writer model has its agreeing verdict for the head; that result holds the pull request: it is not ready until the check passes. While the loop-self-change flag is on in the local overlay, the judge's precheck passes the loop-challenge item only on an agreeing verdict for its head, under the same rule; a missing or failing item keeps the PR unmerged only once the judge-loop-challenge guardrail is in enforce, and is only listed while it is in audit. In both checks a disagreement from any challenger holds the head, also after a later agreement, and an empty commit list, 250 or more commits, or a non-merge commit with no readable Claude trailer, or with any Claude trailer that names no known model, fails closed. While the verdict-carry flag is on in the local overlay, an agreeing verdict on an earlier head counts for the head when a clean merge of main carries that earlier head to it, and a disagreement on any carried head holds the pull request. This command posts only while the loop-self-change flag or the light-path flag is on in the local overlay.",
  when: "A challenger session runs it after reading the diff of a self-change, and again after each new head.",
  whenNot:
    "For a decision brief, use decision post verdict; for a send-back, use judge send-back. The author never runs it.",
  flags: {
    verdict:
      "agree or disagree; disagree fails the loop-challenge item, which keeps the PR unmerged only once judge-loop-challenge is in enforce. With light-path on, a disagree also keeps an activation or judge change not ready, whatever that guardrail's mode.",
    reason: "The strongest argument for the verdict, in plain text.",
    "reason-file":
      "A file holding the reason, for a multi-line one; never pass it beside --reason.",
  },
  operand: "The pull request number, a positive whole number.",
  examples: [
    {
      command: 'harness judge challenge 942 --verdict agree --reason "holds"',
      shows: "the verdict posted on PR 942 for its current head",
    },
    {
      command:
        "harness judge challenge 942 --verdict disagree --reason-file why.md",
      shows: "a multi-line reason against the change",
    },
  ],
  exits: [
    { code: 0, meaning: "the verdict was posted" },
    {
      code: 1,
      meaning:
        "refused and nothing posted: both flags are off, the session is not a challenger or names no model, the PR names no author line, the writers cannot be counted, the challenger's session wrote part of the change, no writer model differs from the challenger's model, the verdict or reason is missing, or a gh call failed",
    },
    {
      code: 2,
      meaning:
        "a usage error: a flag the command does not declare, a second operand, or a flag with no value",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "posts one comment on the pull request, only while the loop-self-change flag or the light-path flag is on",
  },
  seeAlso: ["judge precheck", "pr open", "idea new"],
};
