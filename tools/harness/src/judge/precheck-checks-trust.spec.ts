import { beforeEach, describe, expect, it, vi } from "vitest";
import { carryOf } from "./carry-option.js";
import { gatherChecks, type Checks, type PrComment } from "./checks.js";
import { view } from "./checks-support.js";
import { parseDiff } from "./diff.js";
import { lightHeadsOf, withLightReview } from "./light-review.js";
import { gatheredOf, type GatherRead } from "./precheck-checks.js";
import { lightFields } from "./precheck-light.js";
import { withManifestSides, type Api } from "./precheck-pattern.js";
import { fakeDeps } from "./precheck-support.js";
import { apiFor, readDiff } from "./pr-read.js";
import { trustOf } from "./trusted-comments.js";

vi.mock("./carry-option.js", () => ({ carryOf: vi.fn() }));
vi.mock("./checks.js");
vi.mock("./diff.js");
vi.mock("./light-review.js");
vi.mock("./precheck-light.js");
vi.mock("./precheck-pattern.js");
vi.mock("./pr-read.js");
vi.mock("./service-flag-bump.js");
vi.mock("./integration-check.js", () => ({ integrationGateOn: vi.fn() }));
vi.mock("./trusted-comments.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./trusted-comments.js")>()),
  trustOf: vi.fn(),
}));

const runner = { run: vi.fn() };
const API = vi.fn<Api>();
const PR = view();
const NO_REVIEW_COMMENT: Checks = {
  ci: { result: "pass" },
  coverage: { result: "pass" },
  principlesReview: { result: "missing" },
};
const CARRY_OFF = { base: "main", carryOn: false };
const READ: GatherRead = {
  context: { json: false, options: {}, deps: fakeDeps(runner) },
  root: "/repo",
  repo: "corekraft/kore",
  pr: 42,
  view: PR,
  reviewers: ["reviewer-bot"],
  declaration: { pattern: "no-behaviour-change" as const, idea: undefined },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readDiff).mockResolvedValue({ text: "", local: false });
  vi.mocked(apiFor).mockReturnValue(API);
  vi.mocked(parseDiff).mockReturnValue([]);
  vi.mocked(withManifestSides).mockResolvedValue([]);
  vi.mocked(gatherChecks).mockResolvedValue(NO_REVIEW_COMMENT);
  vi.mocked(carryOf).mockResolvedValue(CARRY_OFF);
  vi.mocked(withLightReview).mockImplementation((checks) => checks);
  vi.mocked(lightHeadsOf).mockResolvedValue([PR.headSha]);
});

describe("gatheredOf gives the light review the owner trust, and prints the verdict notice for an outside verdict", () => {
  it("hands withLightReview the owner trust for a verdict from an outside account, and writes the notice", async () => {
    const outside: PrComment = {
      author: "someone",
      type: "User",
      body: "principles-review: 1 violation",
      createdAt: "2026-12-24T00:00:00Z",
    };
    const stderr = vi.fn<(text: string) => void>();
    const read: GatherRead = {
      ...READ,
      context: { ...READ.context, deps: { ...READ.context.deps, stderr } },
      view: { ...PR, comments: [outside] },
    };
    vi.mocked(lightFields).mockResolvedValue({ light: true });
    vi.mocked(trustOf).mockResolvedValue({ owner: "junners" });

    await gatheredOf(read);

    expect(withLightReview).toHaveBeenCalledExactlyOnceWith(
      NO_REVIEW_COMMENT,
      read.view,
      true,
      [PR.headSha],
      { owner: "junners" },
    );
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining("Left out 1 comment on PR #"),
    );
  });

  it("prints the notice once for a left-out verdict on a change that is not light", async () => {
    const outside: PrComment = {
      author: "someone",
      type: "User",
      body: "principles-review: 1 violation",
      createdAt: "2026-12-24T00:00:00Z",
    };
    const stderr = vi.fn<(text: string) => void>();
    const read: GatherRead = {
      ...READ,
      context: { ...READ.context, deps: { ...READ.context.deps, stderr } },
      view: { ...PR, comments: [outside] },
    };
    vi.mocked(lightFields).mockResolvedValue({ light: false });
    vi.mocked(trustOf).mockResolvedValue({ owner: "junners" });

    await gatheredOf(read);

    expect(stderr).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("Left out 1 comment on PR #"),
    );
  });

  it("prints the notice once for a left-out verdict on a light change", async () => {
    const outside: PrComment = {
      author: "someone",
      type: "User",
      body: "principles-review: 1 violation",
      createdAt: "2026-12-24T00:00:00Z",
    };
    const stderr = vi.fn<(text: string) => void>();
    const read: GatherRead = {
      ...READ,
      context: { ...READ.context, deps: { ...READ.context.deps, stderr } },
      view: { ...PR, comments: [outside] },
    };
    vi.mocked(lightFields).mockResolvedValue({ light: true });
    vi.mocked(trustOf).mockResolvedValue({ owner: "junners" });

    await gatheredOf(read);

    expect(stderr).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("Left out 1 comment on PR #"),
    );
  });
});
