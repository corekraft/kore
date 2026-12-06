import type { CommandHelp } from "../runtime/index.js";

export const pageHelp: CommandHelp = {
  purpose:
    "Checks or publishes one owner decision page (ADR 0223). check reads the page's HTML file and refuses it when it runs or loads anything from elsewhere (any script, iframe, object, embed, meta refresh, form action or event handler, a stylesheet, an @import, a css url() or escape, a css comment, or an address other than an inline image), when it uses an element or an attribute that is not on its allow-list (attributes are an allow-list: only the attributes the reference page uses and the standard presentation and structure attributes may appear, so attributionsrc, ping, poster, background, srcdoc, manifest or any unknown or future attribute is refused), when it holds a comment, declaration or processing instruction, a < inside an attribute, or a tag inside a title, when it lacks the exact Content-Security-Policy meta every page carries, <meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'\">, which the check names to add (a page holds exactly one such meta, and it must sit in head, as the first element in head after <meta charset> and <meta viewport> (either order), before the title and style, so the order is charset, viewport, this tag, then the title and style; another policy, a weakened one and a second copy are refused, and so is a tag in <body>, after body content, inside <noscript>, <template>, <svg> or any other container, after a script, style or link element, or on a page with no <head>), when a link is not one of three forms, an in-page anchor, an issue or pull request on github.com/corekraft/kore, or a markdown file under docs/ on its main branch (no tree/, query, fragment, '..', percent sign or other host), when it lacks a section ADR 0223 rule 3 names (the one-line question with its recommendation and cost, Intent, an inline svg diagram, Your options with one marked recommended, How to answer with an exact reply in a code or pre block, Evidence), or when it does not link its issue. It writes nothing. publish runs the same check, then commits the page to the owner-pages branch as decisions/<issue>.html, regenerates index.html from the open owner items (issues labelled decision:one-way-wait or ready-for-human), pushes without force, and comments the page's link on the issue under the sender line. A page identical to the one on owner-pages writes nothing, and it posts the link only when no comment on the issue carries it yet.",
  when: "When an item that waits on the owner (a one-way brief, a decision:one-way-wait or ready-for-human issue, a charter review) needs its decision page, or its question changed and the page must follow the new question.",
  whenNot:
    "To record, ask or answer a decision: use decision make, decision ask or decision answer. A page is written for an item the owner is already asked about; publish changes only the page on owner-pages and the link on the issue, never the issue's labels or its question.",
  operand:
    "The action: check reads and refuses, publish checks then writes. Give exactly one.",
  flags: {
    issue:
      "The owner item's issue number, alone, such as 3459. The page must link to this issue, and its decisions/<n>.html name uses it.",
    file: "The path to the page's HTML file, relative to the working directory or absolute, such as .kore/report/3459.html. Read in place; written by the decision-page role with the Write tool.",
  },
  examples: [
    {
      command:
        "harness decision page check --issue 3459 --file .kore/report/3459.html",
      shows:
        "the page passes and the line Decision page for #3459 passes ADR 0223 rule 3, or each problem named, one per line, and the exit code 1",
    },
    {
      command:
        "harness decision page publish --issue 3459 --file .kore/report/3459.html",
      shows:
        "the line Published the decision page for #3459 with its URL, the commit and the comment's URL; or that the page is unchanged and already linked, with nothing written",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "check passes the page, or publish published it, commented it, or found it unchanged and linked",
    },
    {
      code: 1,
      meaning:
        "refused with nothing published: the page runs or loads from elsewhere, uses an element or attribute not on the allow-list, holds a css comment or markup the page does not allow, lacks the exact Content-Security-Policy meta in head or has a second one, or has it out of place (outside head, in a container, or after a script, style, link or other element), a link is not one of the three forms, lacks a section, does not link its issue, cannot be read, or fails the sender line; or a git or gh call failed, with the message naming the step",
    },
    {
      code: 2,
      meaning:
        "a usage error: the operand is not check or publish, --issue is not a whole issue number, or --file is missing",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "check writes nothing. publish, when the page changed, adds one commit to owner-pages and pushes it without force, then posts one comment on the issue under the sender line; an unchanged page writes nothing unless its link is missing from the issue, and then posts only that comment.",
  },
  seeAlso: ["decision ask", "decision make"],
};
