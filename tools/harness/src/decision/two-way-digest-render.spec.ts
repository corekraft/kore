import { describe, expect, it } from "vitest";
import {
  DIGEST_LINE_CAP,
  renderTwoWayDigest,
  type DigestFall,
  type DigestItem,
} from "./two-way-digest-render.js";

const SINCE = "2026-11-22";
const COMMAND = `node skills/bin/harness.mjs decision two-way-digest --since ${SINCE}`;
const NO_FALLS = "No falls in this period.";

const DEFAULTED: DigestItem = {
  kind: "default",
  subject: "#2264",
  title: "Pick the default",
  date: "2026-11-27",
  pattern: "feature-flagged",
  product: "harness",
  evidence: "https://example.com/evidence/1",
  mark: "none",
};

const MERGED: DigestItem = {
  kind: "unasked-merge",
  subject: "PR #2362",
  title: "Evidence proof",
  date: "2026-11-26",
  pattern: "no-behaviour-change",
  product: undefined,
  evidence: "https://example.com/evidence/2",
  mark: "none",
};

const REVERTED: DigestItem = {
  kind: "unasked-merge",
  subject: "PR #2300",
  title: "Flag tweak",
  date: "2026-11-28",
  pattern: "feature-flagged",
  product: "harness",
  evidence: undefined,
  mark: "reverted",
};

const FALL: DigestFall = {
  date: "2026-11-24",
  capability: "kore-x",
  product: "kore",
  rung: "built",
};

function merge(index: number): DigestItem {
  return {
    kind: "unasked-merge",
    subject: `PR #${index}`,
    title: `Change ${index}`,
    date: "2026-11-27",
    pattern: "no-behaviour-change",
    product: "harness",
    evidence: "https://example.com/evidence/x",
    mark: "none",
  };
}

describe("renderTwoWayDigest: the header and the whole text", () => {
  it("states the window and the totals before any count or item", () => {
    const digest = renderTwoWayDigest({
      since: SINCE,
      items: [MERGED, DEFAULTED, REVERTED],
      falls: [],
    });

    expect(digest.text.split("\n")[0]).toBe(
      "Two-way digest since 2026-11-22: total 3; defaulted 1; unasked merged 2; overturned or reverted 1",
    );
  });

  it("writes the whole digest exactly: counts by product and pattern, the falls section, then the items", () => {
    const digest = renderTwoWayDigest({
      since: SINCE,
      items: [MERGED, DEFAULTED, REVERTED],
      falls: [],
    });

    expect(digest.text).toBe(
      [
        "Two-way digest since 2026-11-22: total 3; defaulted 1; unasked merged 2; overturned or reverted 1",
        "By product: harness 2, none 1",
        "By pattern: feature-flagged 2, no-behaviour-change 1",
        NO_FALLS,
        "- REVERTED 2026-11-28 unasked merge PR #2300: Flag tweak; pattern feature-flagged; product harness; evidence none recorded",
        "- 2026-11-27 defaulted #2264: Pick the default; pattern feature-flagged; product harness; evidence https://example.com/evidence/1",
        "- 2026-11-26 unasked merge PR #2362: Evidence proof; pattern no-behaviour-change; product none; evidence https://example.com/evidence/2",
      ].join("\n"),
    );
  });
});

describe("renderTwoWayDigest: the counts, the order and the marks", () => {
  it("sorts the counts largest first and then by name, so a tie reads the same every time", () => {
    const digest = renderTwoWayDigest({
      since: SINCE,
      falls: [],
      items: [
        { ...MERGED, product: "images", pattern: "dark launch" },
        {
          ...MERGED,
          subject: "PR #1",
          product: "harness",
          pattern: "dark launch",
        },
        {
          ...MERGED,
          subject: "PR #2",
          product: "harness",
          pattern: "expand-contract",
        },
        {
          ...MERGED,
          subject: "PR #3",
          product: undefined,
          pattern: "expand-contract",
        },
      ],
    });

    const [, byProduct, byPattern] = digest.text.split("\n");
    expect(byProduct).toBe("By product: harness 2, images 1, none 1");
    expect(byPattern).toBe("By pattern: dark launch 2, expand-contract 2");
  });

  it("lists defaults and reverts before plain unasked merges, newest first within each group", () => {
    const digest = renderTwoWayDigest({
      since: SINCE,
      items: [MERGED, DEFAULTED, REVERTED],
      falls: [],
    });

    expect(digest.model.items.map((item) => item.subject)).toEqual([
      "PR #2300",
      "#2264",
      "PR #2362",
    ]);
  });

  it("marks an overturned merge and a reverted one on their own lines, and no other line", () => {
    const overturned: DigestItem = {
      ...MERGED,
      subject: "PR #2290",
      title: "Old merge",
      date: "2026-11-25",
      pattern: "dark launch",
      mark: "overturned",
    };

    const lines = renderTwoWayDigest({
      since: SINCE,
      items: [overturned, DEFAULTED],
      falls: [],
    }).text.split("\n");

    expect(lines.slice(4)).toEqual([
      "- 2026-11-27 defaulted #2264: Pick the default; pattern feature-flagged; product harness; evidence https://example.com/evidence/1",
      "- OVERTURNED 2026-11-25 unasked merge PR #2290: Old merge; pattern dark launch; product none; evidence https://example.com/evidence/2",
    ]);
  });
});

describe("renderTwoWayDigest: the line cap", () => {
  it("holds the whole digest to the line cap, the falls section included, and names the command that lists the rest", () => {
    const items = Array.from({ length: 60 }, (_, index) => merge(index + 1));

    const digest = renderTwoWayDigest({ since: SINCE, items, falls: [] });
    const lines = digest.text.split("\n");

    expect(DIGEST_LINE_CAP).toBe(50);
    expect(lines).toHaveLength(50);
    expect(lines[4]).toBe(
      "- 2026-11-27 unasked merge PR #1: Change 1; pattern no-behaviour-change; product harness; evidence https://example.com/evidence/x",
    );
    expect(lines[49]).toBe(`15 more not shown; list them all with: ${COMMAND}`);
  });

  it("drops nothing from the model when the text stops at the cap", () => {
    const items = Array.from({ length: 60 }, (_, index) => merge(index + 1));

    const digest = renderTwoWayDigest({ since: SINCE, items, falls: [] });

    expect(digest.model.items).toHaveLength(60);
    expect(digest.model.shown).toBe(45);
    expect(digest.model.command).toBe(COMMAND);
  });

  it("shows every item without a rest line when they fit the cap exactly, the no-falls line included", () => {
    const items = Array.from({ length: 46 }, (_, index) => merge(index + 1));

    const digest = renderTwoWayDigest({ since: SINCE, items, falls: [] });

    expect(digest.text.split("\n")).toHaveLength(50);
    expect(digest.text).not.toContain("more not shown");
    expect(digest.model.shown).toBe(46);
  });

  it("holds falls to the same cap, names the command for the falls not shown, and keeps every fall in the model", () => {
    const falls = Array.from({ length: 60 }, (_, index) => ({
      ...FALL,
      capability: `cap-${index + 1}`,
    }));

    const digest = renderTwoWayDigest({ since: SINCE, items: [], falls });
    const lines = digest.text.split("\n");

    expect(lines).toHaveLength(50);
    expect(lines[2]).toBe(
      "- 2026-11-24 fall cap-1 (product kore): rung built lost",
    );
    expect(lines[49]).toBe(`13 more not shown; list them all with: ${COMMAND}`);
    expect(digest.model.falls).toHaveLength(60);
    expect(digest.model.shown).toBe(0);
  });
});

describe("renderTwoWayDigest: the falls", () => {
  it("lists each fall of the period in its own line after the counts and before the items, with its date, capability, product and rung lost", () => {
    const digest = renderTwoWayDigest({
      since: SINCE,
      items: [DEFAULTED],
      falls: [FALL],
    });

    expect(digest.text).toBe(
      [
        "Two-way digest since 2026-11-22: total 1; defaulted 1; unasked merged 0; overturned or reverted 0",
        "By product: harness 1",
        "By pattern: feature-flagged 1",
        "- 2026-11-24 fall kore-x (product kore): rung built lost",
        "- 2026-11-27 defaulted #2264: Pick the default; pattern feature-flagged; product harness; evidence https://example.com/evidence/1",
      ].join("\n"),
    );
    expect(digest.model.falls).toEqual([FALL]);
  });

  it("says so in one line when the period has no falls, and nothing is netted against a count", () => {
    const withFall = renderTwoWayDigest({
      since: SINCE,
      items: [DEFAULTED],
      falls: [FALL],
    });
    const withoutFall = renderTwoWayDigest({
      since: SINCE,
      items: [DEFAULTED],
      falls: [],
    });

    expect(withoutFall.text.split("\n")).toContain(NO_FALLS);
    expect(withFall.text.split("\n")).not.toContain(NO_FALLS);
    expect(withFall.text.split("\n").slice(0, 3)).toEqual(
      withoutFall.text.split("\n").slice(0, 3),
    );
    expect(withFall.model).toMatchObject({
      total: 1,
      defaulted: 1,
      unaskedMerged: 0,
      marked: 0,
    });
  });
});

describe("renderTwoWayDigest: the other readings", () => {
  it("reads an absent evidence link as none recorded, never as an empty link", () => {
    const digest = renderTwoWayDigest({
      since: SINCE,
      items: [REVERTED],
      falls: [],
    });

    expect(digest.text).toContain("evidence none recorded");
    expect(digest.text).not.toContain("evidence undefined");
  });

  it("says nothing was defaulted or merged when the window holds no items, and says so for the falls too", () => {
    const digest = renderTwoWayDigest({ since: SINCE, items: [], falls: [] });

    expect(digest.text).toBe(
      [
        "Two-way digest since 2026-11-22: total 0; defaulted 0; unasked merged 0; overturned or reverted 0",
        "Nothing defaulted or merged unasked in this window.",
        NO_FALLS,
      ].join("\n"),
    );
    expect(digest.model.shown).toBe(0);
  });

  it("wraps the same text in a collapsed section for the inbox block", () => {
    const digest = renderTwoWayDigest({
      since: SINCE,
      items: [DEFAULTED],
      falls: [],
    });

    expect(digest.folded).toBe(
      [
        "<details>",
        "<summary>Two-way digest since 2026-11-22</summary>",
        "",
        digest.text,
        "",
        "</details>",
      ].join("\n"),
    );
  });

  it("is pure: the same items give the same digest, and the input order is not changed", () => {
    const items = [MERGED, DEFAULTED, REVERTED];
    const before = [...items];

    const first = renderTwoWayDigest({ since: SINCE, items, falls: [] });

    expect(renderTwoWayDigest({ since: SINCE, items, falls: [] })).toEqual(
      first,
    );
    expect(items).toEqual(before);
  });
});
