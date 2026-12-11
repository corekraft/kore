import { describe, expect, it } from "vitest";
import type { ChangedFile } from "./diff.js";
import {
  markedFlagsOf,
  overlayOffFlagsOf,
  retirementRefusals,
} from "./retire-precheck.js";
import {
  CATALOG,
  entry,
  FLAG,
  fileWith,
  OTHER,
  OVERLAY,
  ready,
} from "./retire-precheck.fixtures.js";

describe("markedFlagsOf", () => {
  it("names a harness flag whose catalog entry gains the retired mark on one line", () => {
    const files = [
      fileWith(
        CATALOG,
        [],
        [
          `    { "name": "${FLAG}", "kind": "harness", "applies": ["local"], "retired": true },`,
        ],
      ),
    ];
    expect(markedFlagsOf(files)).toEqual([FLAG]);
  });

  it("names a harness flag whose entry is rewritten over several lines with the retired mark", () => {
    const files = [
      fileWith(
        CATALOG,
        [`    { "name": "${FLAG}", "kind": "harness", "applies": ["local"] },`],
        [
          "      {",
          `        "name": "${FLAG}",`,
          '        "kind": "harness",',
          '        "applies": ["local"],',
          '        "retired": true',
          "      },",
        ],
      ),
    ];
    expect(markedFlagsOf(files)).toEqual([FLAG]);
  });

  it("names no flag whose retired mark was already in the base, because a context line is not a change", () => {
    const file: ChangedFile = {
      ...fileWith(CATALOG, []),
      trail: [
        {
          kind: "context",
          text: `    { "name": "${FLAG}", "kind": "harness", "applies": ["local"], "retired": true },`,
          start: false,
        },
      ],
    };
    expect(markedFlagsOf([file])).toEqual([]);
  });

  it("does not attribute the mark to the entry before it, when the mark sits in another object", () => {
    const files = [
      fileWith(
        CATALOG,
        [],
        [
          `    { "name": "other-flag", "kind": "harness", "applies": ["local"] },`,
          `    { "kind": "harness", "applies": ["local"], "retired": true },`,
        ],
      ),
    ];
    expect(markedFlagsOf(files)).toEqual([]);
  });

  it("names no flag when the diff leaves the catalog alone", () => {
    expect(
      markedFlagsOf([fileWith(OVERLAY, [], [`    "${FLAG}": true,`])]),
    ).toEqual([]);
  });
});

describe("markedFlagsOf across hunks", () => {
  it("names no flag from an earlier hunk when a later hunk holds only the mark of its entry", () => {
    const file: ChangedFile = {
      ...fileWith(CATALOG, []),
      trail: [
        {
          kind: "context",
          text: `    { "name": "${OTHER}", "kind": "harness", "applies": ["local"],`,
          start: true,
        },
        { kind: "added", text: `      "retired": true`, start: true },
        { kind: "context", text: "    },", start: false },
      ],
    };
    expect(markedFlagsOf([file])).toEqual([]);
  });
});

describe("markedFlagsOf for an entry that the diff rewrites", () => {
  it("names no flag whose entry already carried the retired mark at the base", () => {
    const base = `    { "name": "${FLAG}", "kind": "harness", "applies": ["local"], "retired": true },`;
    const rewritten = `    { "name": "${FLAG}", "kind": "harness", "applies": ["local"], "retired": true, "note": "reformatted" },`;
    expect(markedFlagsOf([fileWith(CATALOG, [base], [rewritten])])).toEqual([]);
  });
});

describe("retirementRefusals for a retired mark", () => {
  it("refuses a retired mark on a feature flag, which retires by removing its entries", () => {
    expect(retirementRefusals({ ...ready, mode: "marked" })).toEqual([
      expect.stringContaining("is not a harness flag"),
    ]);
  });

  it("refuses the removal of a harness flag, which keeps its catalog entry marked retired", () => {
    expect(
      retirementRefusals({
        ...ready,
        mode: "removed",
        entry: entry({ kind: "harness" }),
      }),
    ).toEqual([expect.stringContaining("marking its catalog entry retired")]);
  });
});

describe("overlayOffFlagsOf", () => {
  it("names a flag whose local overlay entry the diff sets to false", () => {
    const files = [
      fileWith(OVERLAY, [`    "${FLAG}": true,`], [`    "${FLAG}": false,`]),
    ];
    expect(overlayOffFlagsOf(files, [FLAG])).toEqual([FLAG]);
  });

  it("names a flag whose local overlay entry the diff removes and does not add back", () => {
    const files = [fileWith(OVERLAY, [`    "${FLAG}": true,`])];
    expect(overlayOffFlagsOf(files, [FLAG])).toEqual([FLAG]);
  });

  it("names no flag whose local overlay entry the diff leaves true", () => {
    const files = [
      fileWith(OVERLAY, [`    "${FLAG}": true,`], [`    "${FLAG}": true,`]),
    ];
    expect(overlayOffFlagsOf(files, [FLAG])).toEqual([]);
  });

  it("names no flag whose local overlay entry the diff does not touch", () => {
    const files = [fileWith(OVERLAY, [`    "${OTHER}": true,`])];
    expect(overlayOffFlagsOf(files, [FLAG])).toEqual([]);
  });
});

describe("retirementRefusals for the local overlay entry of a retired mark", () => {
  it("accepts a retired mark whose local overlay entry stays true at the head", () => {
    expect(
      retirementRefusals({
        ...ready,
        mode: "marked",
        entry: entry({ kind: "harness" }),
        overlayAtHead: true,
      }),
    ).toEqual([]);
  });

  it("refuses a retired mark whose local overlay entry is not true at the head", () => {
    expect(
      retirementRefusals({
        ...ready,
        mode: "marked",
        entry: entry({ kind: "harness" }),
        overlayAtHead: false,
      }),
    ).toEqual([expect.stringContaining("keeps its local overlay entry true")]);
  });
});
