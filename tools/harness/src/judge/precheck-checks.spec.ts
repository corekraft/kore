import { beforeEach, describe, expect, it, vi } from "vitest";
import { gatherChecks, type Checks, type PrView } from "./checks.js";
import { parseDiff } from "./diff.js";
import { withManifestSides, type Api } from "./manifest-source.js";
import { gatheredOf, readyOf } from "./precheck-checks.js";
import { lightReview } from "./light-review.js";
import { lightFields } from "./precheck-light.js";
import { NO_CLAIMS, fakeDeps } from "./precheck-support.js";
import { apiFor } from "./pr-read.js";

vi.mock("./checks.js");
vi.mock("./diff.js");
vi.mock("./light-review.js");
vi.mock("./manifest-source.js");
vi.mock("./precheck-light.js");
vi.mock("./pr-read.js");

const runner = { run: vi.fn() };
const API = vi.fn<Api>();
const PASSING: Checks = {
  ci: { result: "pass" },
  coverage: { result: "pass" },
  principlesReview: { result: "pass" },
};
const MISSING_REVIEW: Checks = {
  ...PASSING,
  principlesReview: { result: "missing" },
};
const VIEW = {
  baseSha: "base0000",
  body: "",
  comments: [],
  headCommittedAt: undefined,
  headSha: "abc1234",
  rollup: [],
} as PrView;
const READ = {
  context: { json: false, options: {}, deps: fakeDeps(runner) },
  root: "/repo",
  repo: "corekraft/kore",
  pr: 42,
  view: VIEW,
  reviewers: ["reviewer-bot"],
  declaration: { pattern: "feature-flagged" as const, idea: "#10" },
  diff: { text: "", local: false },
};
const TARGET = { repo: "corekraft/kore", pr: 42 };

beforeEach(() => {
  vi.mocked(apiFor).mockReturnValue(API);
  vi.mocked(parseDiff).mockReturnValue([]);
  vi.mocked(withManifestSides).mockResolvedValue([]);
  vi.mocked(gatherChecks).mockResolvedValue(MISSING_REVIEW);
  vi.mocked(lightReview).mockReturnValue({ result: "pass" });
});

describe("gatheredOf passes a light pull request with no review comment", () => {
  it("reports light, and takes its review check from the light review", async () => {
    vi.mocked(lightFields).mockResolvedValue({ light: true });
    vi.mocked(lightReview).mockReturnValue({
      result: "fail",
      detail: "2 violations",
    });

    const gathered = await gatheredOf(READ);

    expect(gathered.light).toBe(true);
    expect(lightReview).toHaveBeenCalledWith(VIEW);
    expect(gathered.base.principlesReview).toEqual({
      result: "fail",
      detail: "2 violations",
    });
  });

  it("keeps the full review check of a pull request that is not light", async () => {
    vi.mocked(lightFields).mockResolvedValue({
      light: false,
      lightReasons: ["flag off"],
    });

    expect(await gatheredOf(READ)).toMatchObject({
      light: false,
      lightReasons: ["flag off"],
      api: API,
      base: MISSING_REVIEW,
    });
    expect(gatherChecks).toHaveBeenCalledWith(runner, "/repo", TARGET, VIEW, [
      "reviewer-bot",
    ]);
  });
});

describe("gatheredOf gathers the checks before it reads the manifest, as the full path always has", () => {
  it("reads no manifest when the checks cannot be gathered", async () => {
    vi.mocked(lightFields).mockResolvedValue({
      light: false,
      lightReasons: [],
    });
    vi.mocked(withManifestSides).mockClear();
    vi.mocked(gatherChecks).mockRejectedValue(new Error("gh failed"));

    await expect(gatheredOf(READ)).rejects.toThrow("gh failed");
    expect(withManifestSides).not.toHaveBeenCalled();
  });
});

describe("readyOf says a pull request is ready only when every check passes", () => {
  it("is ready when every check passes", () => {
    expect(
      readyOf({ patternMatches: true }, PASSING, NO_CLAIMS, undefined),
    ).toBe(true);
  });

  it("is not ready while a check is missing", () => {
    expect(
      readyOf({ patternMatches: true }, MISSING_REVIEW, NO_CLAIMS, undefined),
    ).toBe(false);
  });
});
