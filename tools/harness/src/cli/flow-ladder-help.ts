import type { CommandHelp } from "../runtime/index.js";

export const ladderHelp: CommandHelp = {
  purpose:
    "Prints each capability's rung on the capability ladder (decided, contract, built, proven, live), computed from GitHub for the items its CAPABILITIES.md lists: decided when its decision items are all closed, or an ADR it lists in decided-by is accepted, from the date the ADR gives; contract when its contract pull request merges; built when every implementation merges behind the flag; proven when a live outcome on kore-vps is recorded, or a clearance flag activate accepts for kore-vps; live when the flag is activated on kore-vps. It then prints the rungs climbed and the rungs lost per week, overall and per product, with climbs and falls apart and never netted; a rung held at the end of 2026-11-28 is the starting position, not a climb. A fall is booked for a revert on main of a listed item's pull request, and for a listed issue reopened after it closed, until it closes again. The ledger records one close per issue, so a second reopen of the same issue books no fall. The printed status of each capability is checked against its computed rung, and each listed item that carries no role is printed as a problem. It also prints the time to first live capability of the cross-domain product ship-an-app: the whole days, of 24 hours each, from the merge of #2130 at 2026-11-29T00:17:34Z to the first of its capabilities to be activated on kore-vps, or the days so far, still open, while none is. It sets no target and judges nothing against it; a capability once live stays counted, even if its flag is turned off later. Last, it prints the two-way door share by week of merge (#2187): the share of merged changes whose PR body declares a two-way safety pattern, with the reverts of those changes from main's commits since 2026-11-08, counted against their merge week. The share is declared from each PR body, never a checker's verdict, and is null until a merged change declares one. Then it prints the default share by week of the default (#2189): the decisions decision default closed over all decisions closed that week, by default or by the owner's answer; an audit would-default closes nothing, so it is counted apart; a default is reverted when the owner's first reply after its default comment, or a decision.overturned, follows it, or, while decision-supersedes is on in the local overlay (off by default), when a decision.superseded naming its issue follows it (a later brief that supersedes the decision, #2777), and counts once in its week of default; with the flag off, a superseding decision is not counted and the not-measured list says so; weeks start at the first recorded default, and a week that closed no decision has no share. Every count states what it does not measure. It writes nothing. With the local overlay's marker-known-authors flag on (off by default, [A marker counts only from a known account](https://github.com/corekraft/kore/blob/main/docs/domains/factory/decisions/0220-a-marker-counts-only-from-known-accounts.md)), a reply to a default comment counts only when its author is the ownerLogin in .claude/harness.json as a User, or a kore app account as a Bot; other comments are ignored, and the share refuses, with no share, when a comment carries no author or no type. With the flag off, every comment counts as before.",
  when: "When you want the capability ladder's rungs and the climbs and falls per week, or to find a CAPABILITIES.md status that no longer matches its computed rung.",
  whenNot:
    "For the flow waits and the bottleneck: use flow constraint, or flow report. For one flag's activation status: use flag progress.",
  flags: {
    ledger:
      "A ledger file to read, relative to the working directory; by default the shared ledger in the main checkout. Its main.revert, issue.closed, issue.reopened and flag.activated events are read.",
    "chart-lock":
      "The release's platform-charts.lock.json: a main-lock live run counts as a proof only when its charts equal this lock, as activation requires. Without it no main-lock live run counts. A relative path is read from the repository root.",
  },
  examples: [
    {
      command: "harness flow ladder",
      shows:
        "each capability's rung and whether its status matches it, the climbs and falls per week, the mismatches, the problems, and what is not measured",
    },
    {
      command: "harness flow ladder --json",
      shows:
        "the same figures as one object on stdout, with a null rung for a capability that reaches none",
    },
  ],
  exits: [
    {
      code: 0,
      meaning: "the ladder is printed",
    },
    {
      code: 1,
      meaning:
        "the ledger cannot be opened, the flag domain refuses to read the proofs, the repository cannot be read, a GitHub read fails, or, while marker-known-authors is on, a comment on a default carries no author or no type; the message names the fix",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads CAPABILITIES.md through the knowledge reader, the ledger, the idea records, the environment overlays and the chart lock named by --chart-lock, GitHub through GET calls and one gh pr list of the merged pull requests, and main's commits since 2026-11-08; writes nothing",
  },
  seeAlso: ["flow constraint", "flow report"],
};
