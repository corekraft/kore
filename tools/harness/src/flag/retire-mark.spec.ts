import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  type EntryMember,
  entryMembers,
  entryName,
  entrySpans,
} from "./manifest-entries.js";
import { withRetiredMark } from "./retire-mark.js";

vi.mock("./manifest-entries.js");

const ENTRY_LINE =
  '{ "name": "loop-owner-stop", "kind": "harness", "applies": ["local"], "requires": ["other-flag"] }';
const ENTRY_NO_REQUIRES =
  '{ "name": "loop-owner-stop", "kind": "harness", "applies": ["local"] }';
const ENTRY_RETIRED =
  '{ "name": "loop-owner-stop", "kind": "harness", "applies": ["local"], "retired": true }';
const ENTRY_RETIRED_FALSE =
  '{ "name": "loop-owner-stop", "kind": "harness", "applies": ["local"], "retired": false }';
const OTHER_ENTRY =
  '{ "name": "other-flag", "kind": "harness", "applies": ["local"] }';

function member(entry: string, name: string, value: string): EntryMember {
  const keyStart = entry.indexOf(`"${name}"`);
  const valueStart = entry.indexOf(value, keyStart);
  return { name, keyStart, valueStart, valueEnd: valueStart + value.length };
}

const MEMBERS_BY_ENTRY = new Map<string, EntryMember[]>([
  [
    ENTRY_LINE,
    [
      member(ENTRY_LINE, "name", '"loop-owner-stop"'),
      member(ENTRY_LINE, "kind", '"harness"'),
      member(ENTRY_LINE, "applies", '["local"]'),
      member(ENTRY_LINE, "requires", '["other-flag"]'),
    ],
  ],
  [
    ENTRY_NO_REQUIRES,
    [
      member(ENTRY_NO_REQUIRES, "name", '"loop-owner-stop"'),
      member(ENTRY_NO_REQUIRES, "kind", '"harness"'),
      member(ENTRY_NO_REQUIRES, "applies", '["local"]'),
    ],
  ],
  [
    ENTRY_RETIRED_FALSE,
    [
      member(ENTRY_RETIRED_FALSE, "name", '"loop-owner-stop"'),
      member(ENTRY_RETIRED_FALSE, "kind", '"harness"'),
      member(ENTRY_RETIRED_FALSE, "applies", '["local"]'),
      member(ENTRY_RETIRED_FALSE, "retired", "false"),
    ],
  ],
]);

function givenEntries(text: string, entries: string[]): void {
  vi.mocked(entrySpans).mockReturnValue(
    entries.map((entry) => {
      const start = text.indexOf(entry);
      return [start, start + entry.length];
    }),
  );
}

beforeEach(() => {
  vi.mocked(entryName).mockImplementation(
    (entry) => (JSON.parse(entry) as { name?: unknown }).name,
  );
  vi.mocked(entryMembers).mockImplementation(
    (entry) => MEMBERS_BY_ENTRY.get(entry) ?? [],
  );
});

describe("withRetiredMark", () => {
  it("marks the flag's entry retired, drops its requires, and keeps the other entries", () => {
    const text = `{ "flags": [ ${ENTRY_LINE}, ${OTHER_ENTRY} ] }`;
    givenEntries(text, [ENTRY_LINE, OTHER_ENTRY]);

    expect(withRetiredMark(text, "loop-owner-stop")).toBe(
      `{ "flags": [ ${ENTRY_RETIRED}, ${OTHER_ENTRY} ] }`,
    );
  });

  it("sets an existing retired key to true, without writing a second one", () => {
    const text = `{ "flags": [ ${ENTRY_RETIRED_FALSE} ] }`;
    givenEntries(text, [ENTRY_RETIRED_FALSE]);

    expect(withRetiredMark(text, "loop-owner-stop")).toBe(
      `{ "flags": [ ${ENTRY_RETIRED} ] }`,
    );
  });

  it("refuses a flag the manifest does not declare, and names it", () => {
    const text = `{ "flags": [ ${OTHER_ENTRY} ] }`;
    givenEntries(text, []);

    expect(() => withRetiredMark(text, "missing-flag")).toThrow(
      "does not declare missing-flag",
    );
  });

  it("refuses a manifest with no flags list, and says so", () => {
    expect(() => withRetiredMark("{}\n", "loop-owner-stop")).toThrow(
      "must declare a flags list",
    );
  });

  it("refuses an entry with no members, and names the flag it cannot mark", () => {
    const text = '{ "flags": [ { "name": "loop-owner-stop" } ] }';
    givenEntries(text, ['{ "name": "loop-owner-stop" }']);

    expect(() => withRetiredMark(text, "loop-owner-stop")).toThrow(
      "The entry for loop-owner-stop has no members",
    );
  });
});
