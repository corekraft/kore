import { describe, expect, it, vi } from "vitest";
import {
  bodyAt,
  editPageOf,
  listedDecisionsOf,
  targetsOf,
  type BodyEdit,
} from "./approve-all.js";

vi.mock("./inbox.js", () => ({ INBOX_BLOCK: "decision-inbox" }));
vi.mock("./owner-reply.js", () => ({ authoredByOwner: vi.fn() }));

const START = "<!-- decision-inbox:start -->";
const END = "<!-- decision-inbox:end -->";

function bodyWith(lines: string[]): string {
  return `intro\n${START}\n${lines.join("\n")}\n${END}\ntrailer`;
}

describe("bodyAt reads the owner-items body as it stood at a time, from the diff of the latest edit at or before it", () => {
  it("returns the diff of the latest edit made at or before the time, which is the body after that edit", () => {
    const edits: BodyEdit[] = [
      { editedAt: "2026-11-29T01:00:00Z", diff: "body after the first edit" },
      { editedAt: "2026-11-29T03:00:00Z", diff: "body after the second edit" },
      { editedAt: "2026-11-29T05:00:00Z", diff: "body after the third edit" },
    ];

    expect(bodyAt(edits, "2026-11-29T04:00:00Z")).toBe(
      "body after the second edit",
    );
  });

  it("counts an edit made exactly at the time, since the body at that time is the body after it", () => {
    const edits: BodyEdit[] = [
      { editedAt: "2026-11-29T03:00:00Z", diff: "body after the edit at 03" },
    ];

    expect(bodyAt(edits, "2026-11-29T03:00:00Z")).toBe(
      "body after the edit at 03",
    );
  });

  it("ignores edits made after the time, so a decision the inbox gained later is not in the body", () => {
    const edits: BodyEdit[] = [
      { editedAt: "2026-11-29T05:00:00Z", diff: "body with #2 added" },
      { editedAt: "2026-11-29T01:00:00Z", diff: "body before #2 was added" },
    ];

    expect(bodyAt(edits, "2026-11-29T02:00:00Z")).toBe(
      "body before #2 was added",
    );
  });

  it("returns undefined when no edit was made at or before the time, since no history holds that body", () => {
    const edits: BodyEdit[] = [
      { editedAt: "2026-11-29T05:00:00Z", diff: "body after a later edit" },
    ];

    expect(bodyAt(edits, "2026-11-29T02:00:00Z")).toBeUndefined();
    expect(bodyAt([], "2026-11-29T02:00:00Z")).toBeUndefined();
  });

  it("returns undefined when the latest edit at or before the time has no diff, rather than an older body", () => {
    const edits: BodyEdit[] = [
      { editedAt: "2026-11-29T01:00:00Z", diff: "an older body" },
      { editedAt: "2026-11-29T03:00:00Z", diff: null },
    ];

    expect(bodyAt(edits, "2026-11-29T04:00:00Z")).toBeUndefined();
  });

  it("returns undefined for a time that is not a time, rather than reading any body", () => {
    const edits: BodyEdit[] = [
      { editedAt: "2026-11-29T01:00:00Z", diff: "a body" },
    ];

    expect(bodyAt(edits, "not a time")).toBeUndefined();
  });
});

describe("listedDecisionsOf reads the decision numbers the inbox block lists", () => {
  it("lists each decision's number in the block's order, each once", () => {
    const body = bodyWith([
      "Decision inbox as of 2026-11-29: one-way 2, two-way 0, incomplete 0",
      "One-way, by unblock count:",
      "- #2254 Which store; unblocks 3; opened 2026-11-20; age 9 days",
      "- #2261 Which digest; unblocks 1; opened 2026-11-21; age 8 days",
      "- #2254 Which store; unblocks 3; opened 2026-11-20; age 9 days",
    ]);

    expect(listedDecisionsOf(body)).toEqual([2254, 2261]);
  });

  it("lists every number in a numbers-only inbox, the form the inbox writes when its rows cannot fit", () => {
    const body = bodyWith([
      "Decision inbox as of 2026-11-29: one-way 2, two-way 1, incomplete 1",
      "One-way, by unblock count:",
      "#2300, #2301",
      "Two-way, by default date:",
      "#2302",
      "Incomplete briefs, listed so they can be fixed:",
      "#2303",
    ]);

    expect(listedDecisionsOf(body)).toEqual([2300, 2301, 2302, 2303]);
  });

  it("lists the numbers of a numbers-only inbox whose body has CRLF line endings, as after a web edit", () => {
    const body = `intro\r\n${START}\r\nOne-way, by unblock count:\r\n#2300, #2301\r\n${END}\r\ntrailer`;

    expect(listedDecisionsOf(body)).toEqual([2300, 2301]);
  });

  it("ignores the detail lines under an incomplete brief and any line outside the block", () => {
    const body = `- #9999 outside the block\n${START}\n- #2300 Incomplete one; opened 2026-11-20; age 9 days\n  - question: the brief has no question\n${END}`;

    expect(listedDecisionsOf(body)).toEqual([2300]);
  });

  it("lists only the one-way rows when the block also carries the page and incomplete withheld lines", () => {
    const body = bodyWith([
      "Decision inbox as of 2026-12-06: one-way 1, two-way 0, incomplete 0",
      "One-way, by unblock count:",
      "- #2301 Which store; unblocks 1; opened 2026-12-01; age 5 days",
      "Withheld from the owner: #2300. The factory must write their decision pages before they reach the owner.",
      "Withheld until the factory completes the brief: #2302. The factory must complete each brief before it reaches the owner.",
    ]);

    expect(listedDecisionsOf(body)).toEqual([2301]);
  });

  it("lists nothing for an inbox block that says no decision waits", () => {
    expect(
      listedDecisionsOf(bodyWith(["Decision inbox: no decision waits."])),
    ).toEqual([]);
  });

  it("returns undefined when the block's markers are missing, so the list cannot be read", () => {
    expect(listedDecisionsOf("a body with no inbox block")).toBeUndefined();
  });

  it("returns undefined when the end marker sits above the start marker", () => {
    expect(listedDecisionsOf(`${END}\n${START}`)).toBeUndefined();
  });
});

describe("targetsOf splits the listed decisions into open targets and closed skips", () => {
  it("returns the open ones to act on and the closed ones to skip, each in ascending order and each once", () => {
    const open = new Set([2261, 2254, 2300]);

    expect(targetsOf([2300, 2254, 2270, 2254, 2261], open)).toEqual({
      targets: [2254, 2261, 2300],
      skipped: [2270],
    });
  });

  it("returns no targets and no skips for a list with no decisions", () => {
    expect(targetsOf([], new Set([2254]))).toEqual({
      targets: [],
      skipped: [],
    });
  });
});

describe("editPageOf reads one page of the owner-items body's edit history", () => {
  it("returns the edits with their times and bodies, and the cursor of the next page", () => {
    const page = {
      data: {
        repository: {
          issue: {
            userContentEdits: {
              pageInfo: { hasNextPage: true, endCursor: "cursor-2" },
              nodes: [
                { editedAt: "2026-11-29T05:00:00Z", diff: "newer body" },
                { editedAt: "2026-11-29T03:00:00Z", diff: null },
              ],
            },
          },
        },
      },
    };

    expect(editPageOf(page)).toEqual({
      edits: [
        { editedAt: "2026-11-29T05:00:00Z", diff: "newer body" },
        { editedAt: "2026-11-29T03:00:00Z", diff: null },
      ],
      next: "cursor-2",
    });
  });

  it("has no next page when GitHub reports none", () => {
    const page = {
      data: {
        repository: {
          issue: {
            userContentEdits: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [],
            },
          },
        },
      },
    };

    expect(editPageOf(page)).toEqual({ edits: [], next: undefined });
  });

  it("refuses a page with no edit history, naming the gh call and the next step", () => {
    const message = editPageOf({ data: { repository: null } });

    expect(message).toBeTypeOf("string");
    expect(message).toMatch(/userContentEdits/);
    expect(message).toMatch(/gh auth status/);
  });

  it("refuses an edit with no time, rather than reading it as made at no time", () => {
    const page = {
      data: {
        repository: {
          issue: {
            userContentEdits: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [{ diff: "a body" }],
            },
          },
        },
      },
    };

    expect(editPageOf(page)).toBeTypeOf("string");
  });
});
