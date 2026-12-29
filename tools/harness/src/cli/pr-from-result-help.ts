import type { CommandHelp } from "../runtime/index.js";

export const fromResultHelp: CommandHelp = {
  purpose:
    "Takes one ticket result file to a pull request, behind the flag pr-from-result. It refuses a base that is not a commit of origin/main, and stops with the open pull request's URL when the branch already has one. It refuses a result whose digest is not the sum of its files, and a changed file that the section Files of its ticket does not name or that a fixed rule refuses, before anything is unpacked. It unpacks the result with kore ticket-result unpack into .claude/worktrees/ticket-<n>-result, and scans the written files with the secret scanner of the checkout before any commit. With --digest it commits with kore ticket-result commit with the commit hooks off, makes the branch ticket-<n>-result and pushes it, then runs harness pr open with the ticket's Safety pattern and a body from facts only. It writes no evidence: the lead runs the evidence after the lead reads the diff.",
  when: "When a ticket's result file is ready and a reader has checked its diff, to open its pull request in one command.",
  whenNot:
    "When the result has not been read yet: without --digest the command stops after the unpack and changes nothing else. When a pull request for the branch is already open, it only prints that pull request.",
  flags: {
    digest:
      "The SHA-256 digest that the unpack step printed and a reader named after reading the diff. Without it, the command stops after the unpack. With it, the command commits, pushes and opens the pull request, and refuses a digest that is not the result's.",
    "sandbox-run":
      "Required. The sandbox run name that the lead gives, with lower-case letters, digits and hyphens, at most 63 characters. The pull request body names it.",
  },
  operand: "The result file, a path to a result.json file.",
  examples: [
    {
      command:
        "harness pr from-result .kore/inputs/result-7261.json --sandbox-run run-7261-a",
      shows:
        "the worktree, the digest and the git command that shows the diff, with nothing committed or pushed",
    },
    {
      command:
        "harness pr from-result .kore/inputs/result-7261.json --sandbox-run run-7261-a --digest 6295582f002b4360acbbecb57400bfe460cc2c36333c1e6ac142760527055c5e",
      shows: "the commit, the pushed branch and the pull request URL",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the unpack finished and the command stopped for the diff, or the open pull request was printed, or the pull request was opened",
    },
    {
      code: 1,
      meaning:
        "a step refused: the flag pr-from-result is off, a missing or invalid --sandbox-run, a base not on origin/main, a digest that is not the sum of the files, a changed file that the section Files does not name or a fixed rule refuses, a secret found by the scan, a digest that does not match, a push that failed, a ticket with no Safety pattern line, or harness pr open refused the pattern (the branch is then pushed and no pull request is open)",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "fetches origin main; adds the worktree .claude/worktrees/ticket-<n>-result; with --digest, commits the result in that worktree with the commit hooks off, creates the branch ticket-<n>-result, pushes it to origin, and runs harness pr open, which creates the pull request. It runs no script and no commit hook of the result on this host. Without --digest it changes only the worktree and reads GitHub",
  },
  seeAlso: ["pr open", "pr check"],
};
