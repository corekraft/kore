import { describe, expect, it, vi } from "vitest";
import { runWithOneRerun } from "./chance.js";

describe("the chance failure rule", () => {
  it("counts a test that fails one time and then passes as a chance failure", async () => {
    const runTest = vi
      .fn()
      .mockResolvedValueOnce("failed")
      .mockResolvedValueOnce("passed");

    const result = await runWithOneRerun(runTest);

    expect(result.verdict).toBe("chance-failure");
    expect(result.attempts).toEqual(["failed", "passed"]);
  });

  it("gives a red run when a test fails two times", async () => {
    const runTest = vi
      .fn()
      .mockResolvedValueOnce("failed")
      .mockResolvedValueOnce("failed");

    const result = await runWithOneRerun(runTest);

    expect(result.verdict).toBe("failed");
    expect(runTest).toHaveBeenCalledTimes(2);
  });

  it("runs a test that passes the first time once and gives a green run", async () => {
    const runTest = vi.fn().mockResolvedValueOnce("passed");

    const result = await runWithOneRerun(runTest);

    expect(result.verdict).toBe("passed");
    expect(runTest).toHaveBeenCalledTimes(1);
  });
});
