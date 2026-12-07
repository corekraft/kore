import type { CommandHelp } from "../runtime/index.js";

export const scorecardHelp: CommandHelp = {
  purpose:
    "Writes the loop's weekly scorecard into the loop-scorecard block of the owner-items issue (#1923). The figures cover the seven days up to now. Product outcomes closed: issues closed as completed that carry a product label other than product-factory and product-none, and that a pull request merged in the 28 days up to the run names on a Refs, Closes or Fixes line, or that carry a recorded outcome (an outcome label or a ledger outcome event). Owner interrupts: the shape:decision issues created in the week that no ledger decision.made event names (the advisor decided those), together with the other issues a ledger decision.routed event routed to the owner, each counted once, plus the ledger's owner.asked events, against a target of at most 3. Factory share of work in flight: of the open issues that an open pull request names, the share labelled product-factory, against a limit of 30 percent; it is read at the time of the run. Loop ideas kept: harness ideas with a confirmed outcome in the week; reverted: harness ideas with a harness-change-reverted event in the week. Open hard-limit questions: open shape:decision issues whose question and recommendation the reserved matcher matches, or whose title and body it matches when the brief cannot be read. Open owner items without a decision page: the open issues labelled decision:one-way-wait or ready-for-human, other than the owner-items issue, that have no decision page on the owner-pages branch (Every owner decision comes as a self-contained page with intent, diagrams and options, docs/decisions/0223-every-owner-decision-comes-as-a-self-contained-page-with-intent-diagrams-and-options.md), each with its title and link; a line says none when there are none. They go into the block after the figures, into the stdout, and into --json under ownerItemsWithoutPage, which holds count and items. The figures, targets and baseline do not change. The first write records the baseline from the 14 days before it, per week, on a line inside the block; later runs keep that line. A long title is cut, and when the issue body would be too big the block lists issue numbers only. The factory share of that baseline is the share at the first run. Malformed ledger lines are left out of the figures, and their count is shown. It posts no comment, so it sends no notification. It writes only while the loop-scorecard flag is on in the local overlay (off by default).",
  when: "Once a week, from a schedule on kore-agents, to refresh the owner's view of the loop; with --dry-run at any time to read the figures.",
  whenNot:
    "For flow waits and the bottleneck use flow report; for the capability ladder use flow ladder.",
  flags: {
    "dry-run":
      "reads the same, prints the block, and writes nothing: #1923 is not edited and no baseline is recorded. It runs with the flag off.",
  },
  examples: [
    {
      command: "harness flow scorecard --dry-run",
      shows: "the block that a run would write, and that nothing was written",
    },
    {
      command: "harness flow scorecard --dry-run --json",
      shows:
        "one object with asOf, window, skippedLines, productOutcomes, ownerInterrupts, factoryShare, ideas, hardLimitQuestions, ownerItemsWithoutPage, baseline, dryRun and written",
    },
  ],
  exits: [
    {
      code: 0,
      meaning: "the block was written into #1923, or printed under --dry-run",
    },
    {
      code: 1,
      meaning:
        "refused with nothing written: the flag is off, the ledger cannot be opened, a gh read fails or reaches 1000 items, the owner-pages branch's decisions directory cannot be read, the baseline line in #1923 cannot be read, or a loop-scorecard marker is missing from #1923. The message says what to fix.",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "edits the body of the owner-items issue (#1923) between the loop-scorecard start and end markers, which must already be there. It reads the shared ledger, the idea records, and with gh the closed, open and decision issues, the merged and open pull requests, the issue's body, and the decisions directory of the owner-pages branch (gh api, read only). It posts no comment, changes no label and records no ledger event. Under --dry-run it writes nothing.",
  },
  seeAlso: ["flow report", "flow ladder"],
};
