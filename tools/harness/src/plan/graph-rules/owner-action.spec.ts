import { describe, expect, it } from "vitest";
import { ownerActionFindings } from "./owner-action.js";
import { graphOf, link, ticket } from "./rule-fixtures.js";

describe("owner action rule: an owner action with dependents is a decision", () => {
  it("names an owner action with open dependents, and says to file it as a decision", () => {
    const graph = graphOf(
      [
        ticket(2115, { ownerAction: true }),
        ticket(2120, { shape: "impl" }),
        ticket(2121, { shape: "impl" }),
      ],
      [link(2115, 2120), link(2115, 2121)],
    );
    const found = ownerActionFindings(graph);
    expect(found).toEqual([
      expect.objectContaining({
        rule: "owner-action",
        severity: "error",
        issue: 2115,
      }),
    ]);
    expect(found[0]?.message).toContain(
      "#2115 is an owner action with 2 dependents",
    );
    expect(found[0]?.message).toContain("#2120");
    expect(found[0]?.message).toContain("#2121");
    expect(found[0]?.fix).toContain("shape:decision");
  });

  it("passes an owner action that blocks nothing", () => {
    expect(
      ownerActionFindings(graphOf([ticket(2115, { ownerAction: true })], [])),
    ).toEqual([]);
  });

  it("ignores dependents that are closed, since they are done", () => {
    const graph = graphOf(
      [
        ticket(2115, { ownerAction: true }),
        ticket(2120, { shape: "impl", state: "closed" }),
      ],
      [link(2115, 2120)],
    );
    expect(ownerActionFindings(graph)).toEqual([]);
  });

  it("passes a decision that is marked ready-for-human, since it is already filed as one", () => {
    const graph = graphOf(
      [
        ticket(2, { shape: "decision", ownerAction: true }),
        ticket(3, { shape: "impl" }),
      ],
      [link(2, 3)],
    );
    expect(ownerActionFindings(graph)).toEqual([]);
  });

  it("ignores a ticket that is not an owner action, whatever it blocks", () => {
    const graph = graphOf(
      [ticket(3, { shape: "impl" }), ticket(4, { shape: "impl" })],
      [link(3, 4)],
    );
    expect(ownerActionFindings(graph)).toEqual([]);
  });
});
