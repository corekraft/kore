import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { gatherChecks } from "./checks.js";
import { principlesCheck } from "./checks-review.js";
import { HEAD, REVIEWERS, rollupCheck, view } from "./checks-support.js";

vi.mock("./checks-review.js", () => ({
  current: vi.fn(),
  principlesCheck: vi.fn(),
  reviewCheck: vi.fn(),
}));

const RUNNER = {} as Runner;
const ROOT = "/repo";
const REPO = "corekraft/kore";
const PR = 42;
const CHECK_PASSED = rollupCheck("check");

function gather(
  rollup: ReturnType<typeof rollupCheck>[],
  integration: boolean,
) {
  return gatherChecks(
    RUNNER,
    ROOT,
    { repo: REPO, pr: PR, runs: [], integration },
    view({ rollup, headSha: HEAD }),
    REVIEWERS,
  );
}

describe("judge-ci with the integration gate on", () => {
  it("fails judge-ci for a head whose integration job failed, and names the check", async () => {
    vi.mocked(principlesCheck).mockResolvedValue({ result: "pass" });
    const checks = await gather(
      [CHECK_PASSED, rollupCheck("integration", "COMPLETED", "FAILURE")],
      true,
    );
    expect(checks.ci.result).toBe("fail");
    expect(checks.ci.detail).toContain("integration");
  });

  it("leaves judge-ci pending for a head whose integration job is still running", async () => {
    vi.mocked(principlesCheck).mockResolvedValue({ result: "pass" });
    const checks = await gather(
      [
        CHECK_PASSED,
        rollupCheck(
          "integration",
          "IN_PROGRESS",
          "",
          "",
          "2026-12-11T10:00:00Z",
        ),
      ],
      true,
    );
    expect(checks.ci.result).toBe("pending");
    expect(checks.ci.detail).toContain("integration");
  });

  it("passes judge-ci for a head whose integration job was skipped by the path filter", async () => {
    vi.mocked(principlesCheck).mockResolvedValue({ result: "pass" });
    const checks = await gather(
      [CHECK_PASSED, rollupCheck("integration", "COMPLETED", "SUCCESS")],
      true,
    );
    expect(checks.ci.result).toBe("pass");
  });
});

describe("judge-ci with the integration gate off", () => {
  it("ignores a failed integration job, as before the gate existed", async () => {
    vi.mocked(principlesCheck).mockResolvedValue({ result: "pass" });
    const checks = await gather(
      [CHECK_PASSED, rollupCheck("integration", "COMPLETED", "FAILURE")],
      false,
    );
    expect(checks.ci.result).toBe("pass");
  });
});
