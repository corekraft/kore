import { describe, expect, it } from "vitest";
import { entryMembers, entryName, entrySpans } from "./manifest-entries.js";

function sliceAll(text: string, spans: [number, number][]): string[] {
  return spans.map(([start, end]) => text.slice(start, end));
}

describe("entrySpans", () => {
  it("finds the span of each entry in the flags list and of no object nested in one", () => {
    const text =
      '{ "flags": [ { "name": "a", "meta": { "x": 1 }, "requires": ["b"] }, { "name": "b" } ] }';

    expect(sliceAll(text, entrySpans(text))).toEqual([
      '{ "name": "a", "meta": { "x": 1 }, "requires": ["b"] }',
      '{ "name": "b" }',
    ]);
  });
});

describe("entryMembers", () => {
  it("lists each member of an entry with the span of its value, whatever the value's kind", () => {
    const entry =
      '{ "name": "a", "retired": true, "requires": [ "b" ], "meta": { "x": 1 } }';

    const members = entryMembers(entry);

    expect(members.map((member) => member.name)).toEqual([
      "name",
      "retired",
      "requires",
      "meta",
    ]);
    expect(
      members.map((member) => entry.slice(member.valueStart, member.valueEnd)),
    ).toEqual(['"a"', "true", '[ "b" ]', '{ "x": 1 }']);
  });

  it("reads a string value past its escaped quotes and braces", () => {
    const entry = '{ "label": "say \\"}\\" now", "name": "a" }';

    const members = entryMembers(entry);

    expect(members.map((member) => member.name)).toEqual(["label", "name"]);
    expect(entry.slice(members[0]?.valueStart, members[0]?.valueEnd)).toBe(
      '"say \\"}\\" now"',
    );
  });
});

describe("entryName", () => {
  it("reads the name of an entry", () => {
    expect(entryName('{ "name": "a" }')).toBe("a");
  });

  it("reads no name from an entry that is not valid JSON", () => {
    expect(entryName('{ "name": ')).toBeUndefined();
  });
});
