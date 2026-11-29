import { describe, expect, it } from "vitest";
import { shapeFindings } from "./shape.js";
import { graphOf, ticket } from "./rule-fixtures.js";

describe("shape rule: every open ticket carries a shape", () => {
  it("names an open ticket with no shape, with the shapes to choose from", () => {
    const found = shapeFindings(graphOf([ticket(7)], []));
    expect(found).toEqual([
      expect.objectContaining({ rule: "shape", severity: "error", issue: 7 }),
    ]);
    expect(found[0]?.message).toContain("#7 has no shape");
    expect(found[0]?.fix).toContain("shape:decision");
    expect(found[0]?.fix).toContain("shape:dev-tooling");
  });

  it("passes an open ticket that carries a shape", () => {
    expect(shapeFindings(graphOf([ticket(7, { shape: "impl" })], []))).toEqual(
      [],
    );
  });

  it("leaves a closed ticket with no shape alone, since it is not planned", () => {
    expect(
      shapeFindings(graphOf([ticket(7, { state: "closed" })], [])),
    ).toEqual([]);
  });
});
