import type { CommandHelp } from "../runtime/index.js";

export const syncHelp: CommandHelp = {
  purpose:
    "Mirrors GitHub's open issues and pull requests into bd for the plan 18 lanes: creates the items bd lacks, adds the blocks edges that are missing, and closes the bd items whose GitHub issue or PR has closed. It only adds and closes; it never reopens, deletes, reprioritises or relabels an item. After the writes, each pass proposes the one product lead to start next (plan 18 Step 6): the first product with ready work and no live lead, in computed-priority order, the top product's lane and the factory first, needing a saved Herdr space, and not while the 1-minute load is 8 or more. It also names the running topic lanes to stop, each once every item it held is labelled for a product and picked up, and the running product leads whose product has no ready work left, each to stop (plan 18 Step 6, #2352: a product lead stands only while it has ready work). The proposal starts and stops nothing. Each pass ends by reporting the whole open graph's check, as plan graph-check --all runs it: its findings, its legacy unshaped count and the top findings. The report never fails the sync. With the local overlay's marker-known-authors flag on (off by default), an idea marker or a 'Filed by' grilling marker in an issue body counts only when the issue's author is the ownerLogin in .claude/harness.json as a User, or a kore app account as a Bot; any other issue is planned as a lane item, not left out as an idea or a grilling source. The sync refuses before any write when no ownerLogin is set, or when gh cannot give the issues' authors: set ownerLogin in .claude/harness.json, or check gh auth status, then rerun. The sync also refuses when an open issue with one of the two markers changes during the read: rerun it. A local flag overlay that cannot be read refuses the sync with the flag on or off, and names the cause and the fix. With the flag off, the sync reads and plans as before.",
  when: "Before applying a sync, run it with --dry-run to read the bd writes it would make; run it without --dry-run once they look right.",
  whenNot:
    "To see what is ready to work on, use the queue commands. It syncs the database bd where names for this checkout; to sync another, point BEADS_DIR at it first.",
  flags: {
    "dry-run":
      "Prints the bd writes the sync would make, one line each, and sends nothing to bd. With --json, prints the same writes as one JSON array instead of lines, and the next-lead proposal and the graph report as JSON objects on stderr, since stdout stays the array.",
  },
  examples: [
    {
      command: "harness lanes sync --dry-run",
      shows:
        "a bd database line naming the database read, then the creates, blocks edges and closes the sync would make, one line each, or no writes when bd already matches GitHub; then the next product lead line and the topic lanes to stop; the graph report ends the output",
    },
    {
      command: "harness lanes sync --dry-run --json",
      shows:
        "the bd database as one JSON object on stderr, the same writes as one JSON array on stdout, in the same order, then the next-lead proposal and the graph report as JSON objects on stderr after the database",
    },
    {
      command: "harness lanes sync",
      shows:
        "a bd database line naming the database written, then each write as it lands in bd, in order; a failed write stops the run and names the item, the database and bd's error. Then the next product lead line and the topic lanes to stop, and the graph report ends the output",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the writes were printed (dry run) or applied to bd (no --dry-run), and the graph report was printed after them. A graph report that could not run, or that found something, is printed and never changes this code",
    },
    {
      code: 1,
      meaning:
        "bd where named no database, a GitHub or bd read failed, or a bd write failed: stderr names the read or write that failed and gh's or bd's error, and a failed bd read or write also names the database. Once bd where names it, the database is printed before any read (on stdout, or on stderr under --json). The writes before a failed one stay applied, and a rerun is safe because sync only adds and closes",
    },
    {
      code: 2,
      meaning: "a flag the command does not declare",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "resolves the bd database once with bd where in the checkout, names it before any read or write (as a JSON object on stderr under --json), and passes it to every bd call with --db. Without --dry-run, creates items, adds blocks edges and closes items in that database, one write at a time; with --dry-run it reads GitHub and bd and writes nothing. Then, in both modes, it reads GitHub's open graph once, and with bd's priorities, the product ranking, the live hc terminals, the host's load and the saved spaces under ~/lanes/spaces it proposes the next product lead; it checks that same open graph as plan graph-check --all does, report only",
  },
  seeAlso: [],
};
