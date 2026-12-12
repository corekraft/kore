import { describe, expect, it } from "vitest";
import { checkOutcome } from "./check-outcome.js";

describe("checkOutcome reads a check run by its status and conclusion", () => {
  it("passes a completed check run that succeeded, was neutral or was skipped", () => {
    for (const conclusion of ["SUCCESS", "NEUTRAL", "SKIPPED"]) {
      expect(checkOutcome({ status: "COMPLETED", conclusion })).toBe("pass");
    }
  });

  it("fails a completed check run with any other conclusion", () => {
    expect(checkOutcome({ status: "COMPLETED", conclusion: "FAILURE" })).toBe(
      "fail",
    );
  });

  it("keeps a check run that has not completed pending, whatever its conclusion says", () => {
    expect(checkOutcome({ status: "IN_PROGRESS", conclusion: null })).toBe(
      "pending",
    );
    expect(checkOutcome({ status: "QUEUED" })).toBe("pending");
  });
});

describe("checkOutcome reads a commit status by its state", () => {
  it("passes a commit status that succeeded", () => {
    expect(checkOutcome({ state: "SUCCESS" })).toBe("pass");
  });

  it("keeps a commit status that is pending or expected pending", () => {
    expect(checkOutcome({ state: "PENDING" })).toBe("pending");
    expect(checkOutcome({ state: "EXPECTED" })).toBe("pending");
  });

  it("fails a commit status in any other state, such as an error", () => {
    expect(checkOutcome({ state: "ERROR" })).toBe("fail");
  });
});
