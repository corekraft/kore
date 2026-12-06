import { describe, expect, it, vi } from "vitest";
import { parseProposal } from "./proposal.js";

vi.mock("../plan/index.js", () => ({ SHAPES: ["impl", "decision"] }));

const LABELS = ["shape:impl", "product-factory", "ready-for-agent"];
const GOOD = {
  shape: "shape:impl",
  product: "product-factory",
  reason: "It changes harness code.",
};
const parse = (value: unknown) =>
  parseProposal(
    typeof value === "string" ? value : JSON.stringify(value),
    LABELS,
  );

describe("a triage session's proposal", () => {
  it("gives one shape, one product and the reason", () => {
    expect(parse(GOOD)).toEqual(GOOD);
  });

  it("keeps the reason on one line, with no backtick or comment opener", () => {
    expect(parse({ ...GOOD, reason: "a `b`\n<!-- c\t@d " })).toEqual({
      ...GOOD,
      reason: "a 'b' < !-- c @d",
    });
  });

  it.each([
    ["text that is not JSON", "I think it is impl", "not one JSON object"],
    ["a JSON array", [GOOD], "not one JSON object"],
    [
      "two shapes",
      { ...GOOD, shape: ["shape:impl", "shape:decision"] },
      "exactly one shape",
    ],
    [
      "two shapes in one string",
      { ...GOOD, shape: "shape:impl, shape:decision" },
      "does not exist",
    ],
    ["no product", { shape: "shape:impl", reason: "r" }, "exactly one product"],
    [
      "a shape label the repository lacks",
      { ...GOOD, shape: "shape:decision" },
      "does not exist",
    ],
    [
      "a product label that does not exist",
      { ...GOOD, product: "product-moon" },
      "does not exist",
    ],
    [
      "a real label that is no product",
      { ...GOOD, product: "ready-for-agent" },
      "does not exist",
    ],
    ["no reason", { ...GOOD, reason: " " }, "no reason"],
  ])("is refused for %s", (_name, value, why) => {
    expect(parse(value)).toEqual({ refusal: expect.stringContaining(why) });
  });
});
