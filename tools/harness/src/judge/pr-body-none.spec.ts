import { describe, expect, it } from "vitest";
import { renderPrBody } from "./pr-body.js";

const REASON = "No pattern fits a bug fix in the judge's parser.";

const render = (overrides: Record<string, unknown>) =>
  renderPrBody({
    body: "Fix the parser.",
    pattern: "none",
    reason: REASON,
    noneOn: true,
    ...overrides,
  });

describe("renderPrBody declares none behind the flag", () => {
  it("ends the body with the Safety pattern line, with the Reason line above it", () => {
    expect(render({}).body).toBe(
      `Fix the parser.\n\nReason: ${REASON}\nSafety pattern: none\n`,
    );
  });

  it("writes the Refs line above the Reason line when an issue is given", () => {
    expect(render({ issue: 3449 }).body).toBe(
      `Fix the parser.\n\nRefs #3449\nReason: ${REASON}\nSafety pattern: none\n`,
    );
  });

  it("refuses none as an unknown pattern while the flag is off", () => {
    expect(() => render({ noneOn: false })).toThrow(
      'Unknown safety pattern "none"',
    );
  });

  it("refuses none without a reason, naming the flag to pass", () => {
    expect(() => render({ reason: undefined })).toThrow("--reason");
  });

  it("refuses a blank reason", () => {
    expect(() => render({ reason: "   " })).toThrow("blank");
  });

  it("refuses a reason of more than one sentence", () => {
    expect(() =>
      render({ reason: "It is small. It touches one file." }),
    ).toThrow("more than one sentence");
  });

  it("refuses --reason on a pattern that is not none", () => {
    expect(() =>
      render({ pattern: "feature-flagged", noneOn: false, reason: REASON }),
    ).toThrow("--reason applies only to none");
  });

  it("refuses --expand-step on none, as on every pattern but expand-contract", () => {
    expect(() => render({ expandStep: 547 })).toThrow(
      "--expand-step applies only to expand-contract",
    );
  });
});
