import { describe, expect, it } from "vitest";
import { activationFindings } from "./activation.js";
import { graphOf, link, ticket } from "./rule-fixtures.js";

describe("activation rule: an activation is blocked by a live proof", () => {
  it("passes an activation with a live-proof blocker", () => {
    const graph = graphOf(
      [ticket(1, { shape: "live-proof" }), ticket(2, { shape: "activation" })],
      [link(1, 2, "needed-to-prove")],
    );
    expect(activationFindings(graph)).toEqual([]);
  });

  it("names an activation with no blocker, and says how to add one", () => {
    const found = activationFindings(
      graphOf([ticket(2, { shape: "activation" })], []),
    );
    expect(found).toEqual([
      expect.objectContaining({
        rule: "activation",
        severity: "error",
        issue: 2,
      }),
    ]);
    expect(found[0]?.message).toContain(
      "#2 is an activation with no live-proof blocker",
    );
    expect(found[0]?.fix).toContain("live-proof");
  });

  it("names an activation blocked only by an implementation, not a live proof", () => {
    const graph = graphOf(
      [ticket(1, { shape: "impl" }), ticket(2, { shape: "activation" })],
      [link(1, 2, "needed-to-prove")],
    );
    expect(activationFindings(graph)).toEqual([
      expect.objectContaining({ issue: 2 }),
    ]);
  });

  it("counts a closed live proof as a blocker, since the link still exists", () => {
    const graph = graphOf(
      [
        ticket(1, { shape: "live-proof", state: "closed" }),
        ticket(2, { shape: "activation" }),
      ],
      [link(1, 2, "needed-to-prove")],
    );
    expect(activationFindings(graph)).toEqual([]);
  });

  it("leaves a closed activation alone and a ticket of any other shape", () => {
    const graph = graphOf(
      [
        ticket(2, { shape: "activation", state: "closed" }),
        ticket(3, { shape: "impl" }),
      ],
      [],
    );
    expect(activationFindings(graph)).toEqual([]);
  });
});
