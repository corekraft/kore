import { beforeEach, describe, expect, it, vi } from "vitest";
import { gatherChecks, type Checks } from "./checks.js";
import { view } from "./checks-support.js";
import { parseDiff, type ChangedFile } from "./diff.js";
import { withLightReview } from "./light-review.js";
import { gatheredOf, type GatherRead } from "./precheck-checks.js";
import { lightFields } from "./precheck-light.js";
import { withManifestSides, type Api } from "./precheck-pattern.js";
import { fakeDeps } from "./precheck-support.js";
import { apiFor, readDiff } from "./pr-read.js";
import { integrationGateOn } from "./integration-check.js";

vi.mock("./checks.js");
vi.mock("./diff.js");
vi.mock("./light-review.js");
vi.mock("./precheck-light.js");
vi.mock("./precheck-pattern.js");
vi.mock("./pr-read.js");
vi.mock("./integration-check.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./integration-check.js")>()),
  integrationGateOn: vi.fn(),
}));

const runner = { run: vi.fn() };
const API = vi.fn<Api>();
const PR = view();
const NO_REVIEW_COMMENT: Checks = {
  ci: { result: "pass" },
  coverage: { result: "pass" },
  principlesReview: { result: "missing" },
};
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
  vi.mocked(lightFields).mockResolvedValue({ light: false });
  vi.mocked(withLightReview).mockImplementation((checks) => checks);
});

describe("gatheredOf gives a light pull request its light review of principles-review", () => {
  it("hands the gathered checks, the view and the light verdict to withLightReview", async () => {
    vi.mocked(lightFields).mockResolvedValue({ light: true });

    await gatheredOf(READ);

    expect(withLightReview).toHaveBeenCalledExactlyOnceWith(
      NO_REVIEW_COMMENT,
      PR,
      true,
    );
  });

  it("takes the base checks from withLightReview, not from the gathered checks", async () => {
    vi.mocked(lightFields).mockResolvedValue({ light: true });
    const lightChecks: Checks = {
      ...NO_REVIEW_COMMENT,
      principlesReview: { result: "pass" },
    };
    vi.mocked(withLightReview).mockReturnValue(lightChecks);

    const gathered = await gatheredOf(READ);

    expect(gathered.base).toBe(lightChecks);
  });

  it("keeps the full review check of a pull request that is not light, and passes it as not light", async () => {
    vi.mocked(lightFields).mockResolvedValue({
      light: false,
      lightReasons: ["flag off"],
    });

    expect(await gatheredOf(READ)).toMatchObject({
      light: false,
      lightReasons: ["flag off"],
      api: API,
    });
    expect(withLightReview).toHaveBeenCalledExactlyOnceWith(
      NO_REVIEW_COMMENT,
      PR,
      false,
    );
  });
});

describe("gatheredOf gathers the checks before it reads the manifest, as the full path always has", () => {
  it("reads no manifest when the checks cannot be gathered", async () => {
    vi.mocked(gatherChecks).mockRejectedValue(new Error("gh failed"));

    await expect(gatheredOf(READ)).rejects.toThrow("gh failed");
    expect(withManifestSides).not.toHaveBeenCalled();
  });
});

describe("gatheredOf hands each step the PR's own diff and files", () => {
  it("reads the PR's own diff and parses its text", async () => {
    vi.mocked(readDiff).mockResolvedValue({ text: "diff", local: false });
    await gatheredOf(READ);
    expect(readDiff).toHaveBeenCalledExactlyOnceWith(
      READ.context,
      "/repo",
      "corekraft/kore",
      42,
      PR,
    );
    expect(parseDiff).toHaveBeenCalledWith("diff");
  });

  it("reads the manifest sides between the PR's own base and head", async () => {
    await gatheredOf(READ);
    expect(withManifestSides).toHaveBeenCalledExactlyOnceWith(
      [],
      expect.any(Function),
      "corekraft/kore",
      PR.baseSha,
      PR.headSha,
    );
  });

  it("gives every file reader the PR's api, which reads through gh when gh gave the diff", async () => {
    await gatheredOf(READ);
    expect(apiFor).toHaveBeenCalledExactlyOnceWith(
      READ.context,
      "/repo",
      "corekraft/kore",
      42,
      false,
    );
    expect(vi.mocked(withManifestSides).mock.calls[0]?.[1]).toBe(API);
  });

  it("asks for local git reads when the diff came from local git, so no file read goes to gh", async () => {
    vi.mocked(readDiff).mockResolvedValue({ text: "", local: true });
    await gatheredOf(READ);
    expect(vi.mocked(apiFor).mock.calls[0]?.[4]).toBe(true);
  });
});

describe("gatheredOf reads the light fields of the PR's own files and diff", () => {
  it("reads the light fields with the context, root, declaration, files and raw diff of the PR", async () => {
    const FILE = { path: "a.ts", previousPath: "a.ts" } as ChangedFile;
    vi.mocked(readDiff).mockResolvedValue({ text: "diff a", local: false });
    vi.mocked(parseDiff).mockReturnValue([FILE]);
    vi.mocked(withManifestSides).mockResolvedValue([FILE]);
    await gatheredOf(READ);
    expect(lightFields).toHaveBeenCalledExactlyOnceWith(
      READ.context,
      "/repo",
      READ.declaration,
      [FILE],
      "diff a",
    );
  });

  it("gathers the checks with the runner, root, target, view and reviewers of the PR", async () => {
    await gatheredOf(READ);
    expect(gatherChecks).toHaveBeenCalledExactlyOnceWith(
      runner,
      "/repo",
      { repo: "corekraft/kore", pr: 42 },
      PR,
      ["reviewer-bot"],
    );
  });
});

describe("gatheredOf asks the checks for the integration job while the judge-integration-check flag is on", () => {
  it("asks for the integration job when the flag is on", async () => {
    vi.mocked(integrationGateOn).mockResolvedValue(true);

    await gatheredOf(READ);

    expect(integrationGateOn).toHaveBeenCalledWith(
      READ.context.deps.fs,
      "/repo",
    );
    expect(gatherChecks).toHaveBeenCalledExactlyOnceWith(
      runner,
      "/repo",
      { repo: "corekraft/kore", pr: 42, integration: true },
      PR,
      ["reviewer-bot"],
    );
  });

  it("asks for no integration job when the flag is off, as before the flag existed", async () => {
    vi.mocked(integrationGateOn).mockResolvedValue(false);

    await gatheredOf(READ);

    expect(gatherChecks).toHaveBeenCalledExactlyOnceWith(
      runner,
      "/repo",
      { repo: "corekraft/kore", pr: 42 },
      PR,
      ["reviewer-bot"],
    );
  });
});
