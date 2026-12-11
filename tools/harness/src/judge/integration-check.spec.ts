import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { integrationGateOn, withIntegration } from "./integration-check.js";
import { localFlagOn } from "./self-change-flag.js";

vi.mock("./self-change-flag.js");

const FS = {} as FileSystem;
const ROOT = "/repo";

describe("the judge-integration-check gate", () => {
  it("is on when the local overlay sets the judge-integration-check flag true", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    expect(await integrationGateOn(FS, ROOT)).toBe(true);
    expect(localFlagOn).toHaveBeenCalledExactlyOnceWith(
      FS,
      ROOT,
      "judge-integration-check",
    );
  });

  it("is off when the local overlay sets the judge-integration-check flag false", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    expect(await integrationGateOn(FS, ROOT)).toBe(false);
  });
});

const PASSED = { result: "pass" } as const;
const CHECK_FAILED = {
  result: "fail",
  detail: "check: failure",
} as const;

describe("judge-ci with the integration check", () => {
  it("refuses a head whose integration check failed, and names the check", () => {
    expect(
      withIntegration(PASSED, {
        result: "fail",
        detail: "integration: failure",
      }),
    ).toEqual({ result: "fail", detail: "integration: failure" });
  });

  it("does not pass a head whose integration check is still pending", () => {
    expect(
      withIntegration(PASSED, {
        result: "pending",
        detail: "integration: in_progress",
      }),
    ).toEqual({ result: "pending", detail: "integration: in_progress" });
  });

  it("refuses a head with no integration check on the PR, and names the check", () => {
    expect(
      withIntegration(PASSED, {
        result: "missing",
        detail: 'no "integration" check on the PR',
      }),
    ).toEqual({
      result: "missing",
      detail: 'no "integration" check on the PR',
    });
  });

  it("passes a head whose check and integration check both passed", () => {
    expect(withIntegration(PASSED, PASSED)).toEqual(PASSED);
  });

  it("keeps the check's own refusal when the check failed, even if integration passed", () => {
    expect(withIntegration(CHECK_FAILED, PASSED)).toEqual(CHECK_FAILED);
  });

  it("keeps the check's own refusal when the check and the integration check both failed", () => {
    expect(
      withIntegration(CHECK_FAILED, {
        result: "fail",
        detail: "integration: failure",
      }),
    ).toEqual(CHECK_FAILED);
  });
});
