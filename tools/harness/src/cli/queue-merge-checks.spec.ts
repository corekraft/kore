import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  gatherAppChecks,
  gatherChecks,
  isLightPullRequest,
  type AppChecks,
  type PrView,
} from "../judge/index.js";
import { contextWith } from "./command-support.js";
import { checksOf } from "./queue-merge-checks.js";

type Checks = AppChecks["checks"];

vi.mock("../judge/index.js", async (importOriginal) => ({
  withLightReview: (await importOriginal<typeof import("../judge/index.js")>())
    .withLightReview,
  gatherAppChecks: vi.fn(),
  gatherChecks: vi.fn(),
  isLightPullRequest: vi.fn(),
}));

const VIEW: PrView = {
  baseSha: "b".repeat(40),
  body: "",
  comments: [],
  headCommittedAt: undefined,
  headSha: "a".repeat(40),
  rollup: [],
};

const NO_REVIEW_COMMENT: Checks = {
  ci: { result: "pass" },
  scan: { result: "pass" },
  coverage: { result: "missing" },
  principlesReview: { result: "missing" },
};

const scope = { context: contextWith({}), root: "/repo", mode: { app: false } };
const target = { repo: "o/r", pr: 7 };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(gatherChecks).mockResolvedValue(NO_REVIEW_COMMENT);
  vi.mocked(isLightPullRequest).mockResolvedValue(false);
});

describe("checksOf gives a light pull request its light review of principles-review", () => {
  it("passes the principles-review check of a light pull request with no review comment", async () => {
    vi.mocked(isLightPullRequest).mockResolvedValue(true);
    const checks = await checksOf(scope, target, VIEW, ["junners"]);
    expect(checks.principlesReview).toEqual({ result: "pass" });
    expect(checks.ci).toEqual(NO_REVIEW_COMMENT.ci);
  });

  it("keeps the gathered principles-review check of a pull request that is not light", async () => {
    const checks = await checksOf(scope, target, VIEW, ["junners"]);
    expect(checks).toEqual(NO_REVIEW_COMMENT);
  });

  it("reads the light fields of the pull request it gathers the checks for", async () => {
    await checksOf(scope, target, VIEW, ["junners"]);
    expect(isLightPullRequest).toHaveBeenCalledWith(
      scope.context,
      "/repo",
      "o/r",
      7,
      VIEW,
    );
  });

  it("returns the app checks in app mode and reads no light fields", async () => {
    const appChecks: Checks = {
      ...NO_REVIEW_COMMENT,
      coverage: { result: "pass" },
    };
    vi.mocked(gatherAppChecks).mockResolvedValue({
      checks: appChecks,
    } as never);
    const checks = await checksOf(
      { ...scope, mode: { app: true } },
      target,
      VIEW,
      ["junners"],
    );
    expect(checks).toEqual(appChecks);
    expect(isLightPullRequest).not.toHaveBeenCalled();
  });
});
