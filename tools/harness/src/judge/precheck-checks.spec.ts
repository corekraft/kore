import { beforeEach, describe, expect, it, vi } from "vitest";
import { current, gatherChecks, type Checks } from "./checks.js";
import { review, view } from "./checks-support.js";
import { parseDiff, type ChangedFile } from "./diff.js";
import { gatheredOf, type GatherRead } from "./precheck-checks.js";
import { lightFields } from "./precheck-light.js";
import { withManifestSides, type Api } from "./precheck-pattern.js";
import { fakeDeps } from "./precheck-support.js";
import { apiFor, readDiff } from "./pr-read.js";

vi.mock("./checks.js");
vi.mock("./diff.js");
vi.mock("./precheck-light.js");
vi.mock("./precheck-pattern.js");
vi.mock("./pr-read.js");

const runner = { run: vi.fn() };
const API = vi.fn<Api>();
const PR = view();
const FIX =
  "Fix the findings and push a new head: on a light pull request, a later clean verdict on the same head does not clear this.";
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
});

describe("gatheredOf gives a light pull request its light review of principles-review", () => {
  it("takes the principles-review check from the light review of a light pull request", async () => {
    vi.mocked(lightFields).mockResolvedValue({ light: true });
    vi.mocked(current).mockReturnValue(true);
    const comments = [review("principles-review: 2 violations", "someone")];

    const gathered = await gatheredOf({ ...READ, view: view({ comments }) });

    expect(gathered.light).toBe(true);
    expect(gathered.base.principlesReview).toEqual({
      result: "fail",
      detail: `2 violations. ${FIX}`,
    });
  });

  it("passes the principles-review check of a light pull request with no review comment", async () => {
    vi.mocked(lightFields).mockResolvedValue({ light: true });

    const gathered = await gatheredOf(READ);

    expect(gathered.base.principlesReview).toEqual({ result: "pass" });
  });

  it("keeps the full review check of a pull request that is not light, and reads no light review", async () => {
    vi.mocked(lightFields).mockResolvedValue({
      light: false,
      lightReasons: ["flag off"],
    });

    expect(await gatheredOf(READ)).toMatchObject({
      light: false,
      lightReasons: ["flag off"],
      api: API,
      base: NO_REVIEW_COMMENT,
    });
    expect(current).not.toHaveBeenCalled();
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
