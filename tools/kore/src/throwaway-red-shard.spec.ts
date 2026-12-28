import { describe, expect, it } from "vitest";

describe("throwaway red shard", () => {
  it("fails on purpose, so the shard that runs it goes red", () => {
    expect(true).toBe(false);
  });
});
