import type { CommandHelp } from "../runtime/index.js";

export const challengeHelp: CommandHelp = {
  purpose:
    "Posts a challenger's verdict on a self-change: an activation or a change under the judge while light-path is on, or a PR whose Idea line names a harness idea while loop-self-change is on. The comment names the challenger's session and model, from the spawn environment, and the PR's current head. While the light-path flag is on in the local overlay, the judge's precheck reports checks.lightChallenge for an activation or a change under the judge, which passes on an agreeing verdict for its head as follows: each model that wrote part of the change needs its own agreeing verdict from a challenger session on a model other than that model, and one verdict may cover several writer models; a disagreement from any challenger holds the head, also after a later agreement; the writers are the author lines in the body and the Claude trailers of every commit; an empty commit list and 250 or more commits fail closed; a non-merge commit fails closed when it has no readable Claude trailer or any Claude trailer that names no known model, and a merge commit is exempt from that check, though its trailers still count; that result holds the pull request: it is not ready until the check passes. While the loop-self-change flag is on in the local overlay, the judge's precheck passes the loop-challenge item only on an agreeing verdict for its head as follows: each model that wrote part of the change needs its own agreeing verdict from a challenger session on a model other than that model, and one verdict may cover several writer models; a disagreement from any challenger holds the head, also after a later agreement; the writers are the author lines in the body and the Claude trailers of every commit; an empty commit list and 250 or more commits fail closed; a non-merge commit fails closed when it has no readable Claude trailer or any Claude trailer that names no known model, and a merge commit is exempt from that check, though its trailers still count; a missing or failing item keeps the PR unmerged only once the judge-loop-challenge guardrail is in enforce, and is only listed while it is in audit. This command posts only while the loop-self-change flag or the light-path flag is on in the local overlay. It still reads a single author line, so it refuses a body that names two writers until a later change lets it read them all.",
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
        "refused and nothing posted: both flags are off, the session is not a challenger or names no model, the PR names no author model, the model or session is the author's, the verdict or reason is missing, or a gh call failed",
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
