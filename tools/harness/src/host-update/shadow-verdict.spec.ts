import { describe, expect, it } from "vitest";
import type { CommitVerdict, RangeVerdict } from "./accept-rule.js";
import { rangeFields } from "./shadow-verdict.js";

const heldCommit = (
  sha: string,
  reasons: string[] = ["changes a symlink"],
): CommitVerdict => ({ sha, apply: false, held: true, reasons });

const appliedCommit = (sha: string): CommitVerdict => ({
  sha,
  apply: true,
  held: false,
  reasons: [],
});

const plainCommit = (sha: string): CommitVerdict => ({
  sha,
  apply: false,
  held: false,
  reasons: [],
});

const range = (overrides: Partial<RangeVerdict>): RangeVerdict => ({
  accepted: true,
  head: "head-sha",
  reasons: [],
  commits: [],
  held: [],
  ...overrides,
});

describe("rangeFields, a held range", () => {
  it("keeps the first 20 held commits and counts all 21", () => {
    const held = Array.from({ length: 21 }, (_, index) =>
      heldCommit(`sha-${index}`),
    );
    const fields = rangeFields(range({ accepted: false, held }));
    expect(fields.held).toHaveLength(20);
    expect(fields.held[0]).toStrictEqual({
      sha: "sha-0",
      reasons: ["changes a symlink"],
    });
    expect(fields.held[19]?.sha).toBe("sha-19");
    expect(fields.heldCount).toBe(21);
  });

  it("keeps the first 3 reasons of a held commit and says how many are left out", () => {
    const reasons = ["first", "second", "third", "fourth", "fifth"];
    const fields = rangeFields(
      range({ accepted: false, held: [heldCommit("a", reasons)] }),
    );
    expect(fields.held[0]?.reasons).toStrictEqual([
      "first",
      "second",
      "third",
      "and 2 more",
    ]);
  });

  it("gives the range reasons and a hold verdict", () => {
    const reasons = ["no applied commit is given"];
    const fields = rangeFields(range({ accepted: false, reasons }));
    expect(fields.verdict).toBe("hold");
    expect(fields.reasons).toStrictEqual(reasons);
  });

  it("gives an empty apply list, even when a commit would apply", () => {
    const fields = rangeFields(
      range({
        accepted: false,
        commits: [appliedCommit("a")],
        held: [heldCommit("b")],
      }),
    );
    expect(fields.apply).toStrictEqual([]);
  });
});

describe("rangeFields, an accepted range", () => {
  it("gives accept and names the sha of each commit that applies", () => {
    const fields = rangeFields(
      range({
        commits: [appliedCommit("a"), plainCommit("b"), appliedCommit("c")],
      }),
    );
    expect(fields.verdict).toBe("accept");
    expect(fields.apply).toStrictEqual(["a", "c"]);
    expect(fields.held).toStrictEqual([]);
    expect(fields.heldCount).toBe(0);
  });

  it("gives current when the range has no commit", () => {
    const fields = rangeFields(range({ commits: [] }));
    expect(fields.verdict).toBe("current");
    expect(fields.apply).toStrictEqual([]);
  });

  it("gives current when no commit of the range applies", () => {
    const fields = rangeFields(
      range({ commits: [plainCommit("a"), plainCommit("b")] }),
    );
    expect(fields.verdict).toBe("current");
    expect(fields.apply).toStrictEqual([]);
  });
});
