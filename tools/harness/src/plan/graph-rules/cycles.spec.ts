import { describe, expect, it } from "vitest";
import { cycleFindings } from "./cycles.js";
import { graphOf, link, ticket } from "./rule-fixtures.js";

const tickets = (...numbers: number[]) => numbers.map((n) => ticket(n));

describe("cycle rule: a loop of blocked-by links", () => {
  it("names a two-issue loop once, from its lowest issue", () => {
    const found = cycleFindings(
      graphOf(tickets(1, 2), [link(1, 2), link(2, 1)]),
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      rule: "cycle",
      severity: "error",
      issue: 1,
    });
    expect(found[0]?.message).toContain("#1 blocks #2 blocks #1");
  });

  it("gives a fix that names each blocked-by link of the loop", () => {
    const found = cycleFindings(
      graphOf(tickets(1, 2), [link(1, 2), link(2, 1)]),
    );
    expect(found[0]?.fix).toContain("#2 is blocked by #1");
    expect(found[0]?.fix).toContain("#1 is blocked by #2");
  });

  it("lists each loop of overlapping loops once, and none twice", () => {
    const found = cycleFindings(
      graphOf(tickets(1, 2, 3), [
        link(1, 2),
        link(2, 3),
        link(3, 1),
        link(1, 3),
        link(3, 2),
      ]),
    );
    expect(found.map((finding) => finding.message)).toEqual([
      expect.stringContaining("#1 blocks #2 blocks #3 blocks #1"),
      expect.stringContaining("#1 blocks #3 blocks #1"),
      expect.stringContaining("#2 blocks #3 blocks #2"),
    ]);
    expect(found.map((finding) => finding.issue)).toEqual([1, 1, 2]);
  });

  it("reports an issue blocked by itself as a loop of one", () => {
    const found = cycleFindings(graphOf(tickets(4), [link(4, 4)]));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ rule: "cycle", issue: 4 });
    expect(found[0]?.message).toContain("#4 is blocked by itself");
    expect(found[0]?.fix).toContain("#4");
  });

  it("does not list a path that leads into a loop without returning to its start", () => {
    const found = cycleFindings(
      graphOf(tickets(1, 2, 3), [link(1, 2), link(2, 3), link(3, 2)]),
    );
    expect(found).toHaveLength(1);
    expect(found[0]?.message).toContain("#2 blocks #3 blocks #2");
  });

  it("counts a loop through a closed issue, since its links are still wrong", () => {
    const found = cycleFindings(
      graphOf(
        [ticket(1, { state: "closed" }), ticket(2)],
        [link(1, 2), link(2, 1)],
      ),
    );
    expect(found).toHaveLength(1);
    expect(found[0]?.issue).toBe(1);
  });

  it("reports nothing for a graph with no loop", () => {
    expect(
      cycleFindings(
        graphOf(tickets(1, 2, 3), [link(1, 2), link(2, 3), link(1, 3)]),
      ),
    ).toEqual([]);
  });
});
