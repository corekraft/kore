import { describe, expect, it } from "vitest";
import { GraphReadError, record, unreadable } from "./graph-read-shared.js";

describe("record keeps only a plain object", () => {
  it("returns an object as it is", () => {
    const value = { number: 1 };
    expect(record(value)).toBe(value);
  });

  it.each([
    ["an array", [1, 2]],
    ["null", null],
    ["a string", "text"],
    ["a number", 3],
    ["undefined", undefined],
  ])("returns undefined for %s", (_label, value) => {
    expect(record(value)).toBeUndefined();
  });
});

describe("unreadable says the answer could not be read, and how to fix it", () => {
  it("names what could not be read, and asks for a rerun", () => {
    expect(unreadable("the open issues")).toEqual(
      new GraphReadError(
        "gh returned an unreadable answer for the open issues; rerun the command.",
      ),
    );
  });

  it("is a GraphReadError, so the caller can tell it apart", () => {
    expect(unreadable("issue #5")).toBeInstanceOf(GraphReadError);
  });
});
