import { describe, expect, it } from "vitest";
import { arrayOf, isRow, recordOf, text } from "./json-rows.js";

describe("isRow accepts only a JSON object as a row", () => {
  it("accepts a plain object", () => {
    expect(isRow({ name: "unit-kore" })).toBe(true);
  });

  it("refuses an array, null and a scalar", () => {
    expect(isRow([])).toBe(false);
    expect(isRow(null)).toBe(false);
    expect(isRow("unit-kore")).toBe(false);
  });
});

describe("text reads a string field and gives empty text for anything else", () => {
  it("returns the string it is given", () => {
    expect(text("success")).toBe("success");
  });

  it("gives empty text for a missing or non-string value", () => {
    expect(text(undefined)).toBe("");
    expect(text(7)).toBe("");
  });
});

describe("recordOf reads a JSON object and refuses everything else", () => {
  it("reads the object a run view printed", () => {
    expect(recordOf('{"status":"completed"}')).toEqual({
      status: "completed",
    });
  });

  it("gives undefined for a JSON list or text that is not JSON", () => {
    expect(recordOf("[1]")).toBeUndefined();
    expect(recordOf("HTTP 500")).toBeUndefined();
  });
});

describe("arrayOf reads a JSON list and refuses everything else", () => {
  it("reads the list a run list printed", () => {
    expect(arrayOf('[{"databaseId":777}]')).toEqual([{ databaseId: 777 }]);
  });

  it("gives undefined for a JSON object or text that is not JSON", () => {
    expect(arrayOf('{"databaseId":777}')).toBeUndefined();
    expect(arrayOf("not json")).toBeUndefined();
  });
});
