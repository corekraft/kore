import { describe, expect, it } from "vitest";
import { criticalPathFindings, criticalPathOf } from "./critical-path.js";
import { graphOf, link, ticket } from "./rule-fixtures.js";

const tickets = (...numbers: number[]) => numbers.map((n) => ticket(n));

describe("criticalPathOf: the chain as data, for the graph-check report", () => {
  it("returns the longest chain's tickets in order, with the proof tail", () => {
    expect(
      criticalPathOf(
        graphOf(tickets(1, 2, 3, 4), [
          link(1, 2),
          link(2, 3),
          link(3, 4, "needed-to-prove"),
        ]),
      ),
    ).toEqual({ tickets: [1, 2, 3, 4], proofTail: 1 });
  });

  it("returns undefined while the open tickets form a loop", () => {
    expect(
      criticalPathOf(graphOf(tickets(1, 2), [link(1, 2), link(2, 1)])),
    ).toBeUndefined();
  });

  it("counts a spec issue in the chain, since only the shape rule skips spec issues", () => {
    expect(
      criticalPathOf(
        graphOf([ticket(1, { spec: true }), ticket(2)], [link(1, 2)]),
      ),
    ).toEqual(expect.objectContaining({ tickets: [1, 2] }));
  });

  it("returns undefined when no ticket is open", () => {
    expect(
      criticalPathOf(graphOf([ticket(1, { state: "closed" })], [])),
    ).toBeUndefined();
  });
});

describe("critical path rule: the longest chain of open tickets", () => {
  it("names the longest chain by its tickets, with its depth, as information", () => {
    const found = criticalPathFindings(
      graphOf(tickets(1, 2, 3, 4, 5), [
        link(1, 2),
        link(2, 3),
        link(3, 4),
        link(1, 5),
      ]),
    );
    expect(found).toEqual([
      expect.objectContaining({
        rule: "critical-path",
        severity: "info",
        issue: 1,
      }),
    ]);
    expect(found[0]?.message).toContain("#1 blocks #2 blocks #3 blocks #4");
    expect(found[0]?.message).toContain("4 tickets deep");
  });

  it("counts the trailing needed-to-prove links as the proof tail", () => {
    const found = criticalPathFindings(
      graphOf(tickets(1, 2, 3), [link(1, 2), link(2, 3, "needed-to-prove")]),
    );
    expect(found[0]?.message).toContain("its proof tail is 1 link");
  });

  it("reports an empty proof tail when the chain ends in a build link", () => {
    const found = criticalPathFindings(graphOf(tickets(1, 2), [link(1, 2)]));
    expect(found[0]?.message).toContain("its proof tail is 0 links");
  });

  it("leaves closed tickets and their links out of the chain", () => {
    const found = criticalPathFindings(
      graphOf(
        [ticket(1, { state: "closed" }), ticket(2), ticket(3)],
        [link(1, 2), link(2, 3)],
      ),
    );
    expect(found[0]?.issue).toBe(2);
    expect(found[0]?.message).toContain("#2 blocks #3");
    expect(found[0]?.message).toContain("2 tickets deep");
  });

  it("breaks a tie between two equal chains by the lowest issue number", () => {
    const found = criticalPathFindings(
      graphOf(tickets(5, 6, 1, 2), [link(5, 6), link(1, 2)]),
    );
    expect(found[0]?.issue).toBe(1);
    expect(found[0]?.message).toContain("#1 blocks #2");
  });

  it("reports nothing while the open tickets form a loop, which the cycle rule names", () => {
    expect(
      criticalPathFindings(graphOf(tickets(1, 2), [link(1, 2), link(2, 1)])),
    ).toEqual([]);
  });

  it("reports nothing when no ticket is open", () => {
    expect(
      criticalPathFindings(graphOf([ticket(1, { state: "closed" })], [])),
    ).toEqual([]);
  });
});
