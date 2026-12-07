import { describe, expect, it } from "vitest";
import { PageError } from "./page-error.js";
import { parsePage } from "./page-content.js";
import { validContent } from "./page-content-support.js";

type Step = string | number;
type Edit = (content: unknown) => void;

const parent = (root: unknown, path: readonly Step[]) =>
  path
    .slice(0, -1)
    .reduce<unknown>(
      (node, step) => (node as Record<Step, unknown>)[step],
      root,
    ) as Record<Step, unknown>;
const set =
  (path: Step[], value: unknown): Edit =>
  (root) => {
    parent(root, path)[path.at(-1) ?? ""] = value;
  };
const drop =
  (path: Step[]): Edit =>
  (root) => {
    delete parent(root, path)[path.at(-1) ?? ""];
  };
const items = (root: unknown, path: Step[]): unknown[] =>
  parent(root, [...path, ""]) as unknown as unknown[];
const push =
  (path: Step[], value: unknown): Edit =>
  (root) => {
    items(root, path).push(value);
  };
const pop =
  (path: Step[]): Edit =>
  (root) => {
    items(root, path).pop();
  };

function problemsOf(...edits: Edit[]): string[] {
  const content: unknown = validContent();
  edits.forEach((edit) => edit(content));
  try {
    parsePage(JSON.stringify(content));
  } catch (error) {
    if (error instanceof PageError) {
      return error.message.split("\n").filter((line) => line.startsWith("- "));
    }
    throw error;
  }
  return [];
}

describe("a page file that is whole and plain is accepted as written", () => {
  it("returns the content it was given", () => {
    expect(parsePage(JSON.stringify(validContent()))).toEqual(validContent());
  });

  it("accepts a page with no notAsked list", () => {
    expect(problemsOf(drop(["notAsked"]))).toEqual([]);
  });
});

describe("a page file that is not JSON is refused with the fix", () => {
  it("says the file is not valid JSON", () => {
    expect(() => parsePage("{ nope")).toThrow(
      /The page file is not valid JSON/,
    );
  });

  it("refuses a JSON value that is not an object", () => {
    expect(() => parsePage("[]")).toThrow(/must be one JSON object/);
  });
});

describe("a missing or malformed field is named with its fix", () => {
  it("names a missing top-level field", () => {
    expect(problemsOf(drop(["cost"]))).toEqual([
      '- cost: missing. Add "cost" as a plain string.',
    ]);
  });

  it("names the index of a nested field", () => {
    expect(problemsOf(drop(["options", 1, "reply"]))).toEqual([
      '- options[1].reply: missing. Add "reply" as a plain string.',
    ]);
  });

  it("refuses an empty string", () => {
    expect(problemsOf(set(["title"], " "))).toEqual([
      "- title: is empty. Write at least one word.",
    ]);
  });

  it("refuses a number where a string belongs", () => {
    expect(problemsOf(set(["question"], 4))).toEqual([
      "- question: must be a plain string. Write words, not a number.",
    ]);
  });

  it("refuses a list that is too short", () => {
    expect(problemsOf(set(["diagrams"], []))).toEqual([
      "- diagrams: needs at least 1 item. Add one.",
    ]);
  });

  it("refuses a value that is not a list", () => {
    expect(problemsOf(set(["intent"], "one paragraph"))).toEqual([
      "- intent: must be a list. Write it as [ ... ].",
    ]);
  });

  it("reports every problem, not only the first", () => {
    expect(problemsOf(drop(["cost"]), drop(["title"]))).toHaveLength(2);
  });
});

describe("an unknown field is refused at every level", () => {
  it("refuses one at the top", () => {
    expect(problemsOf(set(["html"], "<b>"))).toEqual([
      "- html: unknown field. Remove it; the page takes only the fields in the example.",
    ]);
  });

  it.each([
    ["an option", set(["options", 0, "colour"], "red"), "options[0].colour"],
    [
      "a panel box",
      set(["diagrams", 0, "today", "groups", 0, "boxes", 0, "x"], 1),
      "diagrams[0].today.groups[0].boxes[0].x",
    ],
    [
      "a source",
      set(["research", 0, "source", "rel"], "x"),
      "research[0].source.rel",
    ],
    ["why", set(["why", "extra"], "x"), "why.extra"],
  ])("refuses one on %s", (_name, edit, path) => {
    expect(problemsOf(edit)).toEqual([
      `- ${path}: unknown field. Remove it; the page takes only the fields in the example.`,
    ]);
  });
});

describe("research cannot be unfinished", () => {
  it("refuses a pending result and names the four allowed ones", () => {
    expect(problemsOf(set(["research", 0, "result"], "pending"))).toEqual([
      '- research[0].result: "pending" is not allowed. Finish the research, then use one of: pass, work-needed, fail, unproven.',
    ]);
  });

  it.each(["pass", "work-needed", "fail", "unproven"])(
    "accepts %s",
    (result) => {
      expect(problemsOf(set(["research", 0, "result"], result))).toEqual([]);
    },
  );
});

describe("a link address must be https", () => {
  it.each([
    "http://example.com/a",
    "javascript:alert(1)",
    "data:text/html,x",
    "//example.com",
    "not a url",
    "ftp://example.com/",
  ])("refuses %s", (url) => {
    expect(problemsOf(set(["evidence", 0, "url"], url))).toEqual([
      "- evidence[0].url: must be an https link. Write a full address that starts with https://.",
    ]);
  });
});

describe("the options must be a real choice", () => {
  it("needs at least two options", () => {
    expect(problemsOf(pop(["options"]), set(["why", "losses"], []))).toContain(
      "- options: needs at least 2 items. Add one.",
    );
  });

  it("needs exactly one recommended option, not none", () => {
    expect(problemsOf(set(["options", 0, "recommended"], false))).toContain(
      '- options: exactly one option must have "recommended": true, and 0 do. Mark the option you recommend.',
    );
  });

  it("needs exactly one recommended option, not two", () => {
    expect(problemsOf(set(["options", 1, "recommended"], true))).toContain(
      '- options: exactly one option must have "recommended": true, and 2 do. Mark the option you recommend.',
    );
  });

  it("refuses two options with one name", () => {
    expect(
      problemsOf(set(["options", 1, "name"], "Second provider")),
    ).toContain(
      '- options[1].name: "Second provider" repeats options[0].name. Give each option its own name.',
    );
  });
});

describe("why this recommendation explains every option that loses", () => {
  it("needs a reason for each option that is not recommended", () => {
    expect(problemsOf(set(["why", "losses"], []))).toEqual([
      '- why.losses: no reason for the option "Do nothing". Add { "option": "Do nothing", "reason": ... }.',
    ]);
  });

  it("refuses a reason for an option that does not exist", () => {
    expect(
      problemsOf(push(["why", "losses"], { option: "Ghost", reason: "x" })),
    ).toEqual([
      '- why.losses[1].option: "Ghost" is not the name of an option that loses. Use one of: Do nothing.',
    ]);
  });

  it("refuses a loss reason for the recommended option", () => {
    expect(
      problemsOf(
        push(["why", "losses"], { option: "Second provider", reason: "x" }),
      ),
    ).toEqual([
      '- why.losses[1].option: "Second provider" is not the name of an option that loses. Use one of: Do nothing.',
    ]);
  });

  it("refuses two reasons for one option", () => {
    expect(
      problemsOf(
        push(["why", "losses"], { option: "Do nothing", reason: "again" }),
      ),
    ).toEqual([
      '- why.losses[1].option: "Do nothing" already has a reason at why.losses[0]. Keep one.',
    ]);
  });
});

describe("a diagram panel is a flow with no ids and no links", () => {
  it("refuses the old links field as an unknown field", () => {
    expect(problemsOf(set(["diagrams", 0, "today", "links"], []))).toEqual([
      "- diagrams[0].today.links: unknown field. Remove it; the page takes only the fields in the example.",
    ]);
  });

  it("refuses an id on a box", () => {
    expect(
      problemsOf(
        set(["diagrams", 0, "today", "groups", 0, "boxes", 0, "id"], "a"),
      ),
    ).toEqual([
      "- diagrams[0].today.groups[0].boxes[0].id: unknown field. Remove it; the page takes only the fields in the example.",
    ]);
  });

  it("refuses an arrow label on the first box of a panel, which has no arrow into it", () => {
    expect(
      problemsOf(
        set(
          ["diagrams", 0, "today", "groups", 0, "boxes", 0, "linkLabel"],
          "x",
        ),
      ),
    ).toEqual([
      "- diagrams[0].today.groups[0].boxes[0].linkLabel: the first box has no arrow into it. Remove it, or move the label to the box after it.",
    ]);
  });

  it("allows an arrow label on a box that follows another, in the same group or the next", () => {
    expect(problemsOf()).toEqual([]);
    expect(
      problemsOf(
        set(
          ["diagrams", 0, "after", "groups", 1, "boxes", 0, "linkLabel"],
          "y",
        ),
      ),
    ).toEqual([]);
  });

  it("refuses a group with no boxes", () => {
    expect(
      problemsOf(set(["diagrams", 0, "today", "groups", 0, "boxes"], [])),
    ).toEqual([
      "- diagrams[0].today.groups[0].boxes: needs at least 1 item. Add one.",
    ]);
  });
});

describe("the optional bill is a table of plain strings", () => {
  it("accepts a bill with a note and one without", () => {
    expect(problemsOf()).toEqual([]);
    expect(problemsOf(drop(["bill", "note"]))).toEqual([]);
    expect(problemsOf(drop(["bill"]))).toEqual([]);
  });

  it("refuses an empty list of columns or of rows", () => {
    expect(problemsOf(set(["bill", "columns"], []))).toContain(
      "- bill.columns: needs at least 1 item. Add one.",
    );
    expect(problemsOf(set(["bill", "rows"], []))).toEqual([
      "- bill.rows: needs at least 1 item. Add one.",
    ]);
  });

  it("refuses a row whose cells do not match the columns, naming the row", () => {
    expect(problemsOf(push(["bill", "rows"], ["only one"]))).toEqual([
      "- bill.rows[2]: has 1 cell and the table has 2 columns. Give every row one cell per column.",
    ]);
    expect(problemsOf(push(["bill", "rows"], ["a", "b", "c"]))).toEqual([
      "- bill.rows[2]: has 3 cells and the table has 2 columns. Give every row one cell per column.",
    ]);
  });

  it("refuses a cell that is not a plain string, an empty note and an unknown field", () => {
    expect(problemsOf(set(["bill", "rows", 0, 1], 5))).toEqual([
      "- bill.rows[0][1]: must be a plain string. Write words, not a number.",
    ]);
    expect(problemsOf(set(["bill", "note"], " "))).toEqual([
      "- bill.note: is empty. Write at least one word.",
    ]);
    expect(problemsOf(set(["bill", "total"], "x"))).toEqual([
      "- bill.total: unknown field. Remove it; the page takes only the fields in the example.",
    ]);
  });
});
