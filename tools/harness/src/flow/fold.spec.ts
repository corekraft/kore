import { describe, expect, it, vi } from "vitest";
import { maxOf, minOf } from "./fold.js";

describe("minOf and maxOf over 130k numbers", () => {
  it("folds 130k numbers, past the argument limit a spread would overflow, to their least and greatest", () => {
    const values = Array<number>(130_000).fill(5);
    values[0] = 1;
    values[129_999] = 9;
    expect(minOf(values)).toBe(1);
    expect(maxOf(values)).toBe(9);
  });

  it("passes Math.min and Math.max two arguments per step, never the sequence spread into them", () => {
    const min = vi.spyOn(Math, "min");
    const max = vi.spyOn(Math, "max");
    minOf([3, 1, 2]);
    maxOf([3, 1, 2]);
    expect(min.mock.calls).toEqual([
      [Infinity, 3],
      [3, 1],
      [1, 2],
    ]);
    expect(max.mock.calls).toEqual([
      [-Infinity, 3],
      [3, 1],
      [3, 2],
    ]);
  });
});

describe("minOf and maxOf on other inputs", () => {
  it("returns Infinity and -Infinity for no values, as Math.min and Math.max do with no arguments", () => {
    expect(minOf([])).toBe(Infinity);
    expect(maxOf([])).toBe(-Infinity);
  });

  it("returns the one value when there is one", () => {
    expect(minOf([4])).toBe(4);
    expect(maxOf([4])).toBe(4);
  });

  it("propagates NaN, as Math.min and Math.max do", () => {
    expect(minOf([1, Number.NaN, 2])).toBeNaN();
    expect(maxOf([1, Number.NaN, 2])).toBeNaN();
  });

  it("folds any iterable, a generator included, without building an array", () => {
    function* three() {
      yield 3;
      yield 8;
      yield -2;
    }
    expect(minOf(three())).toBe(-2);
    expect(maxOf(three())).toBe(8);
  });
});
