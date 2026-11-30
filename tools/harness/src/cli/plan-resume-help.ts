import type { CommandHelp } from "../runtime/index.js";

/** The help record of `plan resume`; the command reads it from here, so the usage text and the code stay in step. */
export const resumeHelp: CommandHelp = {
  purpose:
    "Writes or reads the one `## Resume` comment per issue, the resume state of work prepared ahead (plan 18, #2231). write takes the state on stdin and posts it with its sender line from the spawn environment and the main commit it was checked against: the comment is created, or the one there is updated in place. read prints that comment and reports re-check needed when main has moved on from the commit it was checked against.",
  when: "When a lane parks work it prepared ahead, to leave its resume state on the issue for a stateless session that returns later (write); when that session starts, to read what was prepared and whether it must be re-checked against main before it is acted on (read).",
  whenNot:
    "Not to open a pull request for prepared work: it opens none. Not to write the state by hand on GitHub: a comment without its sender line and its main commit is not a Resume comment. Not from the main session: write needs the spawn environment to sign the sender line.",
  flags: {
    issue:
      "The issue whose Resume comment is written or read: its number, such as 2231, or its link. Required.",
  },
  operand:
    "write or read: write posts the state read from stdin as the one Resume comment; read prints it. Any other operand is refused with the usage line.",
  examples: [
    {
      command: "harness plan resume write --issue 2231",
      shows:
        "Wrote the Resume comment on #2231, created or updated in place, checked against the main commit it names",
    },
    {
      command: "harness plan resume read --issue 2231 --json",
      shows:
        "one JSON object with found, the sender, the checked and current main commits, recheck and the state; found is false when the issue has no Resume comment",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the comment was written, or the state was read and printed (with re-check needed when main has moved on), or the issue has no Resume comment to read",
    },
    {
      code: 1,
      meaning:
        "the operand or --issue is missing or wrong, the spawn environment is not set (run from a session that harness session spawn started), the state on stdin is empty, the issue has two Resume comments or a comment whose main line is missing, or gh could not read or write; stderr names the cause and the fix, and nothing is written",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "write creates or updates the one Resume comment on the issue with gh, and changes no file; read reads only and posts nothing. Work prepared ahead opens no pull request, so it counts toward no flow limit.",
  },
  seeAlso: ["plan graph-check"],
};
