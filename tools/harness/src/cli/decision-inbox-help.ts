// The help record of `decision inbox` (plan 18, #2262; ADR 0191). It sits beside the command file, which
// attaches it, so no command file outgrows its size budget.
import type { CommandHelp } from "../runtime/index.js";

export const decisionInboxHelp: CommandHelp = {
  purpose:
    "Writes the open owner decisions and the two-way digest into the owner-items issue (#1923). It reads the open shape:decision issues, routes each one (a one-way wait or a paused decision lists as one-way, an incomplete brief lists with the fields it lacks), counts what each would unblock, and renders the inbox block. It reads the digest window from the owner's last untagged comment on #1923, at least seven days back, and renders the two-way digest block for that window. It writes both blocks of #1923 in one block write: the text outside them is kept, and a missing marker refuses with nothing written. An oversized body first shortens the two-way digest to its counts and the newest lines, with a line that points at decision two-way-digest for the rest, and refuses with nothing written only when the inbox block alone is too big. With the local overlay's decision-inbox-recheck flag on (off by default), it first reads main's head and checks each brief's Resume state against it: a brief checked against an older main is held back from the list, not listed, and the run names its researcher and both commits (printed under the list, and as held in --json) until a researcher refreshes it with harness plan resume write --issue <n>. With the local overlay's decision-inbox-counter flag on (off by default), each row gets a line under it: the strongest counter-argument on the brief's current digest (the newest verdict's), its challenger kind (in-product or outside-product) and the verdict comment's link, or Counter-argument: no challenger verdict yet when none exists; an incomplete row always says so. It posts no comment, so it sends no notification.",
  when: "When the owner wants the owner-items issue refreshed from the terminal: the inbox and the digest then match the decisions and merges as they stand now.",
  whenNot:
    "When the owner has a decision to answer: that is decision answer, which closes or labels one. When the owner only wants to read the digest for a day: decision two-way-digest prints it without touching #1923.",
  flags: {
    "dry-run":
      "renders both blocks and prints them, and writes nothing: #1923 is not edited. The reads are the same as a real run's.",
  },
  examples: [
    {
      command: "harness decision inbox",
      shows:
        "the inbox block and the folded two-way digest as text, then a line that says both blocks were written into the owner-items issue",
    },
    {
      command: "harness decision inbox --dry-run --json",
      shows:
        "one object: dryRun true, written false, the digest window's first day, the inbox block's text and the digest's model; #1923 is unchanged",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the inbox and the digest were written into #1923, or, under --dry-run, rendered and printed with nothing written",
    },
    {
      code: 1,
      meaning:
        "refused with nothing written: the ledger cannot be opened, a gh call fails, the owner's login or the repository name cannot be read, the local overlay's decision-two-way-check flag is malformed, the local overlay's decision-inbox-recheck flag is malformed, the local overlay's decision-inbox-counter flag is malformed, the ladder cannot be read, a marker is missing from #1923, the inbox block alone would make the body oversized, or, with decision-inbox-recheck on, main's head or a brief's Resume state cannot be read (a Resume comment is refused when it is duplicated or has no Checked against main line). The message says what to fix.",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "edits the body of the owner-items issue (#1923) between its two marked blocks, in one block write. It reads the ledger's defaults and overturns, the open issues and their comments, the merged pull requests, the commits on main, the owner-items issue's comments, and the capability ladder's facts. With decision-inbox-recheck on it also reads main's head and each open brief's Resume comment. It posts no comment and changes no label. Under --dry-run it reads the same and writes nothing.",
  },
  seeAlso: ["decision answer", "decision two-way-digest", "decision post"],
};
