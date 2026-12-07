import { MARKER_AUTHORS_HELP } from "../marker-author/index.js";
import type { CommandHelp } from "../runtime/index.js";

export const decisionInboxHelp: CommandHelp = {
  purpose: `Writes the open owner decisions and the two-way digest into the owner-items issue (#1923). It reads the open shape:decision issues, routes each one (a one-way wait or a paused decision lists as one-way, an incomplete brief lists with the fields it lacks), counts what each would unblock, and renders the inbox block. It reads the digest window from the owner's last untagged comment on #1923, at least seven days back, and renders the two-way digest block for that window. It writes both blocks of #1923 in one block write: the text outside them is kept, and a missing marker refuses with nothing written. An oversized body first shortens the two-way digest to its counts and the newest lines, with a line that points at decision two-way-digest for the rest; then it shortens each row's title to 160, 80, then 40 characters, ending a cut title with an ellipsis and the issue that holds the whole title, so every row keeps its number, route, unblock count and age. If the rows at 40 characters still leave the body over the limit, it writes the inbox as numbers only: each open decision's number under its route, with the route counts, and no title, unblock count, age, missing-field line or counter-argument line, so every decision stays a link from #1923, and decision approve-all reads the same numbers. It refuses with nothing written only when even those forms leave the body over the limit, and names the size of the text it does not write. With the local overlay's decision-inbox-recheck flag on (off by default), it first reads main's head and checks each brief's Resume state against it: a brief checked against an older main is held back from the list, not listed, and the run names its researcher and both commits (printed under the list, and as held in --json) until a researcher refreshes it with harness plan resume write --issue <n>. With the local overlay's decision-inbox-counter flag on (off by default), each row gets a line under it: the strongest counter-argument on the brief's current digest (the newest verdict's), its challenger kind (in-product or outside-product) and the verdict comment's link, or Counter-argument: no challenger verdict yet when none exists; an incomplete row always says so. It posts no comment, so it sends no notification. With decision-brief-dedupe on in the local overlay (off by default), a brief with no verdict of its own, or whose text is not that of the latest round once two challenger rounds are spent, is routed by the latest challenger round, counted across the briefs it supersedes. With the local overlay's decision-unreadable-verdict flag on (off by default, ADR 0219), a challenger verdict comment that carries the verdict marker but cannot be read counts as doubt, and routes its brief to the owner while decision-charter-matcher is on. With the local overlay's decision-no-default-advisor flag on (off by default), a brief that names no default and that no hard limit, secret path or owner-reserved category keeps is not listed: the advisor decides it. With the local overlay's decision-doubt-to-advisor flag on (off by default, ADR 0227), a brief whose door is in doubt, which the owner does not keep, is not listed either: the advisor decides it with a second challenger on a model other than the first's. With either of those two flags on, the money screen (decision/money-screen.ts, ADR 0226 and ADR 0227) also keeps with the owner a brief whose question, recommendation, options, reversibility and tried lines name money, a price, a domain or server order or a cloud bucket, or whose screened text is empty: such a brief is listed as one-way, and the advisor does not decide it. Each one-way decision reads the state of its owner decision page on owner-pages ([Every owner decision comes as a self-contained page](../../docs/decisions/0223-every-owner-decision-comes-as-a-self-contained-page-with-intent-diagrams-and-options.md)), and links the page when it is current or stale. A missing, stale or unknown page is reported on stderr and recorded as a decision.page-warned ledger event. With the local overlay's owner-page-gate flag on (off by default), the written block leaves out a one-way decision whose page is missing, stale or unreadable, and names each one in a line; the other rows and the digest are still written. The block also leaves out an incomplete brief with no hold label and names it in one line that says the factory must complete it; an incomplete brief with a hold label stays when its page is current. The header counts every row the block withholds, and the block never says that no decision waits while it withholds one. The printed inbox and --json still show every row. With the flag off, a stale page is marked stale on its page line. Whatever the flag, the command lists under the inbox the open items labelled ready-for-human or decision:one-way-wait that have no current page, as #number (label) on stdout and as withoutPage in --json; start the decision-page role for each ([The owner page gate exempts a default hold label, records a charter review as an open gap, and leaves triage reporting only](../../docs/decisions/0231-the-owner-page-gate-exempts-a-default-hold-label-records-a-charter-review-as-an-open-gap-and-leaves-triage-reporting-only.md)). ${MARKER_AUTHORS_HELP}`,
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
        "one object: dryRun true, written false, the digest window's first day, the inbox text (the printed rows, not the block's), the digest's model and withoutPage, the items with no current decision page as {number, label} (null when that read fails, and [] when every item has a page); #1923 is unchanged",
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
        "refused with nothing written: the ledger cannot be opened, a gh call fails, the owner's login or the repository name cannot be read, the local overlay's decision-two-way-check flag is malformed, the local overlay's decision-inbox-recheck flag is malformed, the local overlay's decision-inbox-counter flag is malformed, the local overlay's owner-page-gate flag is malformed, the ladder cannot be read, a marker is missing from #1923, even the shortest forms of the digest and the inbox leave the body oversized, or, with decision-inbox-recheck on, main's head or a brief's Resume state cannot be read (a Resume comment is refused when it is duplicated or has no Checked against main line). The message says what to fix.",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "edits the body of the owner-items issue (#1923) between its two marked blocks, in one block write. It reads the ledger's defaults and overturns, the open issues and their comments, the merged pull requests, the commits on main, the owner-items issue's comments, and the capability ladder's facts. With decision-inbox-recheck on it also reads main's head and each open brief's Resume comment. It posts no comment and changes no label. It appends a decision.page-warned event to the ledger for each one-way decision whose page is not current. Under --dry-run it reads the same, writes nothing to #1923 and appends no event.",
  },
  seeAlso: ["decision answer", "decision two-way-digest", "decision post"],
};
