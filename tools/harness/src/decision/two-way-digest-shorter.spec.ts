import { describe, expect, it } from "vitest";
import {
  renderTwoWayDigest,
  type DigestItem,
} from "./two-way-digest-render.js";

const SINCE = "2026-11-22";
const COMMAND = `node skills/bin/harness.mjs decision two-way-digest --since ${SINCE}`;
const HEADER = `Two-way digest since ${SINCE}: total 3; defaulted 0; unasked merged 3; overturned or reverted 0`;

function item(index: number, title = `Change ${index}`): DigestItem {
  return {
    kind: "unasked-merge",
    subject: `PR #${index}`,
    title,
    date: "2026-11-27",
    pattern: "no-behaviour-change",
    product: "harness",
    evidence: undefined,
    mark: "none",
  };
}

function linesOf(folded: string): string[] {
  return folded.split("\n").slice(3, -2);
}

describe("renderTwoWayDigest offers shorter texts of the same digest", () => {
  it("offers one shorter text per line the full text keeps after its counts, each one line shorter than the last", () => {
    const digest = renderTwoWayDigest({
      since: SINCE,
      items: [item(1), item(2), item(3)],
      falls: [],
    });

    expect(digest.shorter.map((text) => linesOf(text).length)).toEqual([
      7, 6, 5, 4,
    ]);
  });

  it("ends the shortest text with the counts and a line that names the command for the rest", () => {
    const digest = renderTwoWayDigest({
      since: SINCE,
      items: [item(1), item(2), item(3)],
      falls: [],
    });

    expect(linesOf(digest.shorter.at(-1) ?? "")).toEqual([
      HEADER,
      "By product: harness 3",
      "By pattern: no-behaviour-change 3",
      `4 more not shown; list them all with: ${COMMAND}`,
    ]);
  });

  it("keeps the counts in every shorter text, so the header and both counts are never cut", () => {
    const digest = renderTwoWayDigest({
      since: SINCE,
      items: [item(1), item(2), item(3)],
      falls: [],
    });

    for (const text of digest.shorter) {
      expect(text).toContain(HEADER);
      expect(text).toContain("By product: harness 3");
      expect(text).toContain(`list them all with: ${COMMAND}`);
    }
  });

  it("gives a digest of 100000 characters a shortest text of its counts alone, well under the limit", () => {
    const items = Array.from({ length: 50 }, (_, index) =>
      item(index + 1, "t".repeat(2_000)),
    );
    const digest = renderTwoWayDigest({ since: SINCE, items, falls: [] });

    expect(digest.folded.length).toBeGreaterThan(65_536);
    expect(digest.shorter.at(-1)?.length ?? Infinity).toBeLessThan(1_000);
    expect(digest.shorter.at(-1)).toContain("By product: harness 50");
  });
});
