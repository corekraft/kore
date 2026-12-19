import { expect, test } from "vitest";
import { renderedAnswer, type RenderResult } from "./rendered-answer.js";

test("accepts a rendered result that has a block", () => {
  const result: RenderResult = {
    product: "flags",
    block: { caller: "orders" },
  };

  expect(renderedAnswer(result)).toEqual({ kind: "accepted" });
});

test("refuses a rendered result with no block, and names the cause and the next step", () => {
  const result: RenderResult = { product: "flags" };

  const answer = renderedAnswer(result);

  expect(answer.kind).toBe("refused");
  if (answer.kind !== "refused") {
    return;
  }
  expect(answer.reason).toContain("flags");
  expect(answer.nextStep).toMatch(/\S/);
});
