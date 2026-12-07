import { describe, expect, it } from "vitest";
import { PAGE, RESULTS, type Shape } from "./page-shape.js";

type Record = Extract<Shape, { kind: "record" }>;
type List = Extract<Shape, { kind: "list" }>;

const record = (shape: Shape | undefined): Record => {
  if (shape?.kind !== "record") {
    throw new Error("expected a record shape");
  }
  return shape;
};
const list = (shape: Shape | undefined): List => {
  if (shape?.kind !== "list") {
    throw new Error("expected a list shape");
  }
  return shape;
};

const page = record(PAGE);

describe("the page schema names every field an author may write", () => {
  it("takes exactly these top-level fields and no other", () => {
    expect(Object.keys(page.fields).sort()).toEqual([
      "bill",
      "cost",
      "diagrams",
      "evidence",
      "intent",
      "notAsked",
      "options",
      "ownerSteps",
      "question",
      "recommendation",
      "research",
      "title",
      "why",
    ]);
  });

  it("makes only notAsked and bill optional", () => {
    expect([...(page.optional ?? [])].sort()).toEqual(["bill", "notAsked"]);
  });
});

describe("the research result has no pending word", () => {
  it("allows exactly pass, work-needed, fail and unproven", () => {
    expect([...RESULTS]).toEqual(["pass", "work-needed", "fail", "unproven"]);
    const finding = record(list(page.fields["research"]).item);
    expect(finding.fields["result"]).toEqual({
      kind: "choice",
      values: RESULTS,
    });
    expect(RESULTS).not.toContain("pending");
  });
});

describe("the lists need the least a decision needs", () => {
  it("needs at least two options and one of each other required list", () => {
    expect(list(page.fields["options"]).min).toBe(2);
    for (const name of [
      "intent",
      "diagrams",
      "research",
      "ownerSteps",
      "evidence",
    ]) {
      expect(list(page.fields[name]).min).toBe(1);
    }
  });

  it("leaves the losses list open, because the cross check names each missing reason", () => {
    const why = record(page.fields["why"]);
    expect(list(why.fields["losses"]).min).toBe(0);
  });
});

describe("a diagram panel is a flow with no ids and no links", () => {
  const diagram = record(list(page.fields["diagrams"]).item);
  const panel = record(diagram.fields["today"]);

  it("gives today and after the same panel shape", () => {
    expect(diagram.fields["after"]).toBe(diagram.fields["today"]);
  });

  it("takes a title, groups and an optional caption", () => {
    expect(Object.keys(panel.fields).sort()).toEqual([
      "caption",
      "groups",
      "title",
    ]);
    expect(panel.optional).toEqual(["caption"]);
  });

  it("takes a title, an optional detail and an optional linkLabel on each box, and no id", () => {
    const group = record(list(panel.fields["groups"]).item);
    const box = record(list(group.fields["boxes"]).item);
    expect(Object.keys(box.fields).sort()).toEqual([
      "detail",
      "linkLabel",
      "title",
    ]);
    expect([...(box.optional ?? [])].sort()).toEqual(["detail", "linkLabel"]);
    expect(list(group.fields["boxes"]).min).toBe(1);
  });
});

describe("the bill is a table of plain strings", () => {
  const bill = record(page.fields["bill"]);

  it("takes columns, rows and an optional note", () => {
    expect(Object.keys(bill.fields).sort()).toEqual([
      "columns",
      "note",
      "rows",
    ]);
    expect(bill.optional).toEqual(["note"]);
  });

  it("needs at least one column, one row, and one cell in each row", () => {
    expect(list(bill.fields["columns"]).min).toBe(1);
    const rows = list(bill.fields["rows"]);
    expect(rows.min).toBe(1);
    expect(list(rows.item).min).toBe(1);
  });
});

describe("a finding may name the live run that settles it", () => {
  const finding = record(list(page.fields["research"]).item);

  it("takes settledBy as a plain string beside the finding's other fields", () => {
    expect(Object.keys(finding.fields).sort()).toEqual([
      "check",
      "date",
      "finding",
      "result",
      "settledBy",
      "source",
    ]);
    expect(finding.fields["settledBy"]).toEqual({ kind: "text" });
    expect(finding.optional).toEqual(["settledBy"]);
  });
});
