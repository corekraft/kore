import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { gatherChecks } from "./checks.js";
import { principlesCheck } from "./checks-review.js";
import { HEAD, REVIEWERS, rollupCheck, view } from "./checks-support.js";
import { withIntegration } from "./integration-check.js";

vi.mock("./checks-review.js", () => ({
  current: vi.fn(),
  principlesCheck: vi.fn(),
  reviewCheck: vi.fn(),
}));

vi.mock("./integration-check.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./integration-check.js")>()),
  withIntegration: vi.fn(),
}));

const RUNNER = {} as Runner;
const ROOT = "/repo";
const REPO = "corekraft/kore";
const PR = 42;
const CHECK_PASSED = rollupCheck("check");
const INTEGRATION_FAILED = rollupCheck("integration", "COMPLETED", "FAILURE");
const COMBINED = { result: "fail", detail: "combined" } as const;

function gather(integration: boolean) {
  return gatherChecks(
    RUNNER,
    ROOT,
    { repo: REPO, pr: PR, runs: [], integration, trust: undefined },
    view({ rollup: [CHECK_PASSED, INTEGRATION_FAILED], headSha: HEAD }),
    REVIEWERS,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(principlesCheck).mockResolvedValue({ result: "pass" });
  vi.mocked(withIntegration).mockReturnValue(COMBINED);
});

describe("gatherChecks gives judge-ci the integration check when the gate is on", () => {
  it("combines the check with the integration job's check, in that order", async () => {
    await gather(true);
    expect(withIntegration).toHaveBeenCalledExactlyOnceWith(
      { result: "pass" },
      { result: "fail", detail: "integration: FAILURE" },
    );
  });

  it("gives judge-ci the result of the combined check", async () => {
    expect((await gather(true)).ci).toEqual(COMBINED);
  });
});

describe("gatherChecks leaves judge-ci as the check alone when the gate is off", () => {
  it("does not read the integration job into judge-ci", async () => {
    const checks = await gather(false);
    expect(withIntegration).not.toHaveBeenCalled();
    expect(checks.ci).toEqual({ result: "pass" });
  });
});
