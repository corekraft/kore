import { describe, expect, it } from "vitest";
import { goalWorsening, type GoalFigures } from "./goal.js";

const figures = (
  productOutcomes: number,
  ownerInterrupts: number,
): GoalFigures => ({ productOutcomes, ownerInterrupts });

describe("the goal's worsening", () => {
  it("names product outcomes that fell past the threshold", () => {
    expect(goalWorsening(figures(10, 2), figures(8, 2), 0.1)).toEqual([
      "product outcomes went from 10 to 8",
    ]);
  });

  it("names owner interrupts that rose past the threshold", () => {
    expect(goalWorsening(figures(10, 2), figures(10, 3), 0.1)).toEqual([
      "owner interrupts went from 2 to 3",
    ]);
  });

  it("counts a first owner interrupt as worse", () => {
    expect(goalWorsening(figures(1, 0), figures(1, 1), 0.1)).toEqual([
      "owner interrupts went from 0 to 1",
    ]);
  });

  it("names both when both got worse", () => {
    expect(goalWorsening(figures(2, 1), figures(1, 2), 0.1)).toHaveLength(2);
  });

  it.each([
    ["held", figures(10, 2), figures(10, 2)],
    ["got better", figures(10, 2), figures(12, 0)],
    ["moved inside the noise", figures(20, 20), figures(19, 21)],
    ["had nothing either side", figures(0, 0), figures(0, 0)],
  ])("is empty when the goal %s", (_name, before, after) => {
    expect(goalWorsening(before, after, 0.1)).toEqual([]);
  });
});
