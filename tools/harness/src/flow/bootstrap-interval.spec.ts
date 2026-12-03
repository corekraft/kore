import { beforeEach, describe, expect, it, vi } from "vitest";
import { bootstrapDifferenceInterval } from "./bootstrap-interval.js";
import { seededRandom } from "./seeded-random.js";

vi.mock("./seeded-random.js", () => ({ seededRandom: vi.fn() }));

const scripted = (values: number[]) => {
  const queue = [...values];
  return () => queue.shift() ?? 0;
};

describe("bootstrapDifferenceInterval", () => {
  beforeEach(() => {
    vi.mocked(seededRandom).mockReset();
  });

  it("starts the generator from the given seed, so the same seed gives the same interval", () => {
    vi.mocked(seededRandom).mockReturnValue(scripted([0, 0, 0]));
    bootstrapDifferenceInterval([0, 10], [0], {
      seed: 42,
      resamples: 1,
      confidence: 0.5,
    });
    expect(seededRandom).toHaveBeenCalledExactlyOnceWith(42);
  });

  it("reads the nearest-rank percentiles of the resampled differences", () => {
    vi.mocked(seededRandom).mockReturnValue(
      scripted([0, 0, 0, 0.9, 0.9, 0, 0.9, 0, 0, 0.9, 0.9, 0]),
    );
    expect(
      bootstrapDifferenceInterval([0, 10], [0], {
        seed: 1,
        resamples: 4,
        confidence: 0.5,
      }),
    ).toEqual({ low: 5, high: 10 });
  });

  it("gives a point interval when both arms hold one value, whatever the seed", () => {
    vi.mocked(seededRandom).mockReturnValue(
      scripted([0.2, 0.7, 0.4, 0.1, 0.9, 0.5]),
    );
    expect(
      bootstrapDifferenceInterval([5], [2], {
        seed: 9,
        resamples: 3,
        confidence: 0.95,
      }),
    ).toEqual({ low: 3, high: 3 });
  });
});
