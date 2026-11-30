import { describe, expect, it } from "vitest";
import { LanesError } from "./lanes-error.js";
import {
  enumOf,
  fieldOf,
  labelNames,
  numberOf,
  rowsIn,
  rowsOf,
  subIssueTotalOf,
} from "./reader-rows.js";

describe("rowsOf", () => {
  it("returns the object rows of a JSON list and drops anything else", () => {
    expect(rowsOf('[{"number":1}, 2, null, {"number":3}]', "gh")).toEqual([
      { number: 1 },
      { number: 3 },
    ]);
  });

  it("refuses output that is not a JSON list, naming the read and telling the person to run it by hand", () => {
    expect(() => rowsOf("not json", "gh issue list")).toThrow(LanesError);
    expect(() => rowsOf("not json", "gh issue list")).toThrow(
      /gh issue list returned unreadable output.*run it by hand/,
    );
  });
});

describe("rowsIn", () => {
  it("returns the object rows of a nested list", () => {
    expect(rowsIn([{ issue_id: "a" }, "x", null])).toEqual([{ issue_id: "a" }]);
  });

  it("holds no rows for an absent or non-list field", () => {
    expect(rowsIn(undefined)).toEqual([]);
    expect(rowsIn({ total: 1 })).toEqual([]);
  });
});

describe("enumOf", () => {
  it("returns the value when it is an allowed state", () => {
    expect(enumOf("OPEN", ["OPEN", "CLOSED"], "issue #1")).toBe("OPEN");
  });

  it("names the state, the allowed states and the reader change when it is not one", () => {
    expect(() => enumOf("MERGED", ["OPEN", "CLOSED"], "issue #1")).toThrow(
      /issue #1 has state "MERGED".*allowed states are OPEN, CLOSED.*must be updated/,
    );
  });
});

describe("numberOf", () => {
  it("returns the number of a row", () => {
    expect(numberOf({ number: 7 }, "an issue")).toBe(7);
  });

  it("refuses a row with no number and says the reader must change, not that a rerun helps", () => {
    expect(() => numberOf({ title: "x" }, "an issue")).toThrow(
      /gh returned an issue with no number.*the reader must be updated/,
    );
  });
});

describe("subIssueTotalOf", () => {
  it("returns gh's sub-issue total", () => {
    expect(subIssueTotalOf({ subIssuesSummary: { total: 3 } }, 9)).toBe(3);
  });

  it("refuses a row with no total, since guessing none would place a parent", () => {
    expect(() => subIssueTotalOf({ subIssuesSummary: {} }, 9)).toThrow(
      /issue #9 with no sub-issue total.*the reader must be updated/,
    );
    expect(() => subIssueTotalOf({}, 9)).toThrow(LanesError);
  });
});

describe("labelNames and fieldOf", () => {
  it("returns the names of GitHub's label objects, and none for another shape", () => {
    expect(labelNames([{ name: "spec" }, { color: "x" }, "plan-18"])).toEqual([
      "spec",
    ]);
    expect(labelNames(undefined)).toEqual([]);
  });

  it("returns a string field, and the empty string for any other value", () => {
    expect(fieldOf({ body: "text" }, "body")).toBe("text");
    expect(fieldOf({ body: null }, "body")).toBe("");
    expect(fieldOf({}, "body")).toBe("");
  });
});
