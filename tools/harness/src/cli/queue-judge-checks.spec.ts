import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  gatherAppChecks,
  gatherChecks,
  isLightPullRequest,
  trustOf,
  withLightReview,
  type PrView,
} from "../judge/index.js";
import { contextWith } from "./command-support.js";
import { checksOf } from "./queue-judge-reads.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  gatherAppChecks: vi.fn(),
  gatherChecks: vi.fn(),
  isLightPullRequest: vi.fn(),
  lightHeadsOf: vi.fn(),
  trustOf: vi.fn(),
  withLightReview: vi.fn(),
}));

const PASS = { result: "pass" } as const;
const CHECKS = { ci: PASS, coverage: PASS, principlesReview: PASS };
const TRUST = { owner: "junners" };
const TARGET = { repo: "o/r", pr: 7 };
const REVIEWERS = ["junners"];
const VIEW = { comments: [] } as unknown as PrView;
const context = contextWith({ runner: { run: vi.fn() } });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(gatherAppChecks).mockResolvedValue({
    checks: CHECKS,
    unverified: [],
  });
  vi.mocked(gatherChecks).mockResolvedValue(CHECKS);
  vi.mocked(withLightReview).mockReturnValue(CHECKS);
  vi.mocked(isLightPullRequest).mockResolvedValue(false);
});

describe("checksOf gives the principles review the trust the target names", () => {
  it("gives the app check the trust, so a verdict from an outside account is refused", async () => {
    vi.mocked(trustOf).mockResolvedValue(TRUST);
    await checksOf(
      { context, root: "/repo", mode: { app: true } },
      TARGET,
      VIEW,
      REVIEWERS,
    );
    expect(gatherAppChecks).toHaveBeenCalledWith(
      expect.anything(),
      "/repo",
      { ...TARGET, trust: TRUST },
      expect.anything(),
      REVIEWERS,
    );
  });

  it("gives the full check the trust, and the same trust to the light review", async () => {
    vi.mocked(trustOf).mockResolvedValue(TRUST);
    await checksOf(
      { context, root: "/repo", mode: { app: false } },
      TARGET,
      VIEW,
      REVIEWERS,
    );
    expect(gatherChecks).toHaveBeenCalledWith(
      expect.anything(),
      "/repo",
      { ...TARGET, trust: TRUST },
      expect.anything(),
      REVIEWERS,
    );
    expect(withLightReview).toHaveBeenCalledWith(
      CHECKS,
      expect.anything(),
      false,
      expect.anything(),
      TRUST,
    );
  });

  it("passes the target unchanged when marker-known-authors is off", async () => {
    vi.mocked(trustOf).mockResolvedValue(undefined);
    await checksOf(
      { context, root: "/repo", mode: { app: true } },
      TARGET,
      VIEW,
      REVIEWERS,
    );
    expect(gatherAppChecks).toHaveBeenCalledWith(
      expect.anything(),
      "/repo",
      TARGET,
      expect.anything(),
      REVIEWERS,
    );
  });
});
