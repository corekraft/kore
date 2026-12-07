import type { CommandHelp } from "../runtime/index.js";

export const pageHelp: CommandHelp = {
  purpose:
    "Checks, renders or publishes one owner decision page (ADR 0223) from a JSON file. The author writes plain strings in JSON; one renderer escapes every value into a fixed template, so no author text can add markup, a script or a load from the network. check validates the file and writes nothing: each problem names its field and the fix, an unknown field is refused, a research result of pending is refused (research must be finished), an unproven finding needs settledBy, a label and an https url of the open issue that schedules the live run that settles it, and no other result takes it, that url must be https://github.com/corekraft/kore/issues/<n>, a link must be https, every non-recommended option needs its reason in why, and the first box of a panel takes no linkLabel, since no arrow leads into it. An optional bill (columns, rows of the same width, and a note) shows as a table under What the bill would be. render does the same, then writes the HTML to the file named by --out for a local preview. publish does the same, then reads each settledBy issue and refuses one that is not open, does not exist, is a pull request or is the page's own issue, and scans the page and the index with the pinned secret scanner (trufflehog), writing nothing when it flags either or cannot run, then commits the page to the owner-pages branch as decisions/<issue>.html, regenerates index.html from every open issue that has a page under decisions/, pushes without force, and comments the page's link on the issue under the sender line. Before it renders, publish reads the issue body's last edit time, or its creation time when the body was never edited, and writes that time into the page as a body-edited meta, so an edited body gives a page that differs from the published one; it refuses, writing nothing, when that read fails. A page identical to the one on owner-pages writes nothing, and it posts the link only when no comment on the issue carries it yet.",
  when: "When an item that waits on the owner (a one-way brief, a decision:one-way-wait or ready-for-human issue, a charter review) needs its decision page, or its question changed and the page must follow the new question.",
  whenNot:
    "To record, ask or answer a decision: use decision make, decision ask or decision answer. A page is written for an item the owner is already asked about; publish changes only the page on owner-pages and the link on the issue, never the issue's labels or its question.",
  operand:
    "The action: check validates, render writes the HTML locally, publish writes to owner-pages. Give exactly one, then the issue number (such as 3459, alone) and the path to the page's JSON file, such as .kore/report/3459.json. The page links this issue, and its decisions/<n>.html name uses it.",
  flags: {
    out: "render only: the path of the HTML file to write, relative to the working directory or absolute, such as .kore/report/3459.html. check and publish refuse it.",
  },
  examples: [
    {
      command: "harness decision page check 3459 .kore/report/3459.json",
      shows:
        "the line Decision page for #3459 is valid, or each problem named with its field and the fix, one per line, and the exit code 1",
    },
    {
      command:
        "harness decision page render 3459 .kore/report/3459.json --out .kore/report/3459.html",
      shows:
        "the line Rendered the decision page for #3459 and the HTML file to open in a browser",
    },
    {
      command: "harness decision page publish 3459 .kore/report/3459.json",
      shows:
        "the line Published the decision page for #3459 with its URL, the commit and the comment's URL; or that the page is unchanged and already linked, with nothing written",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "check passed the file, render wrote the HTML, or publish published it, commented it, or found it unchanged and linked",
    },
    {
      code: 1,
      meaning:
        "refused with nothing written: the file cannot be read, is not JSON, or has a problem the message names with its field and the fix; or the sender line cannot be written; or publish refused a settledBy issue, or publish could not read the issue body's edit time, or the secret scan flagged the page or the index or could not run; or a git or gh call failed, with the message naming the step; a gh failure after the push leaves the page published with no link, and rerunning publish posts the link only when no comment on the issue carries it yet",
    },
    {
      code: 2,
      meaning:
        "a usage error: the action is not check, render or publish, the issue is not a whole number, the file is missing, render has no --out, or check or publish was given --out",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "check writes nothing. render writes the one file named by --out. publish, when the page changed, adds one commit to owner-pages and pushes it without force, then posts one comment on the issue under the sender line; an unchanged page writes nothing unless its link is missing from the issue, and then posts only that comment.",
  },
  seeAlso: ["decision ask", "decision make"],
};
