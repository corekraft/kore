import { beforeEach, describe, expect, it, vi } from "vitest";
import { carryOf } from "./carry-option.js";
import { gatherChecks, type Checks } from "./checks.js";
import { OTHER_HEAD, view } from "./checks-support.js";
import { parseDiff, type ChangedFile } from "./diff.js";
import { lightHeadsOf, withLightReview } from "./light-review.js";
import { gatheredOf, type GatherRead } from "./precheck-checks.js";
import { lightFields } from "./precheck-light.js";
import { withManifestSides, type Api } from "./precheck-pattern.js";
import { fakeDeps } from "./precheck-support.js";
import { apiFor, readDiff } from "./pr-read.js";
import { integrationGateOn } from "./integration-check.js";
import { serviceFlagBumpCheck } from "./service-flag-bump.js";
vi.mock("./carry-option.js", () => ({ carryOf: vi.fn() }));
vi.mock("./checks.js");
vi.mock("./diff.js");
vi.mock("./light-review.js");
vi.mock("./precheck-light.js");
vi.mock("./precheck-pattern.js");
vi.mock("./pr-read.js");
vi.mock("./service-flag-bump.js");
vi.mock("./trusted-comments.js", () => ({ trustOf: vi.fn() }));
vi.mock("./integration-check.js", () => ({ integrationGateOn: vi.fn() }));
const runner = { run: vi.fn() };
const API = vi.fn<Api>();
const PR = view();
const NO_REVIEW_COMMENT: Checks = {
  ci: { result: "pass" },
  coverage: { result: "pass" },
  principlesReview: { result: "missing" },
};
const CARRY_ON = { base: "main", carryOn: true };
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
  vi.mocked(lightFields).mockResolvedValue({ light: false });
  vi.mocked(withLightReview).mockImplementation((checks) => checks);
  vi.mocked(lightHeadsOf).mockResolvedValue([PR.headSha]);
});

describe("gatheredOf gives a light pull request its light review of principles-review", () => {
  it("hands the gathered checks, the view, the light verdict and the heads it counts to withLightReview", async () => {
    vi.mocked(lightFields).mockResolvedValue({ light: true });

    await gatheredOf(READ);

    expect(withLightReview).toHaveBeenCalledExactlyOnceWith(
      NO_REVIEW_COMMENT,
      PR,
      true,
      [PR.headSha],
      undefined,
    );
  });

  it("hands withLightReview the heads the verdict carry counts, so a finding on a carried earlier head is read", async () => {
    vi.mocked(lightFields).mockResolvedValue({ light: true });
    vi.mocked(carryOf).mockResolvedValue(CARRY_ON);
    vi.mocked(lightHeadsOf).mockResolvedValue([PR.headSha, OTHER_HEAD]);

    await gatheredOf(READ);

    expect(lightHeadsOf).toHaveBeenCalledExactlyOnceWith(
      { runner, root: "/repo", repo: "corekraft/kore" },
      PR,
      ["reviewer-bot"],
      CARRY_ON,
      undefined,
    );
    expect(withLightReview).toHaveBeenCalledExactlyOnceWith(
      NO_REVIEW_COMMENT,
      PR,
      true,
      [PR.headSha, OTHER_HEAD],
      undefined,
    );
  });

  it("reads no carried heads for a pull request that is not light, so no carry read runs for it", async () => {
    vi.mocked(carryOf).mockResolvedValue(CARRY_ON);

    await gatheredOf(READ);

    expect(lightHeadsOf).not.toHaveBeenCalled();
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
      [PR.headSha],
      undefined,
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
      { repo: "corekraft/kore", pr: 42, carry: CARRY_OFF, mergedResult: true },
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
      {
        repo: "corekraft/kore",
        pr: 42,
        carry: CARRY_OFF,
        integration: true,
        mergedResult: true,
      },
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
      { repo: "corekraft/kore", pr: 42, carry: CARRY_OFF, mergedResult: true },
      PR,
      ["reviewer-bot"],
    );
  });
});

describe("gatheredOf gives the checks the PR's verdict carry", () => {
  it("reads the carry from the flag and the PR, and hands it to the checks and back", async () => {
    vi.mocked(carryOf).mockResolvedValue(CARRY_ON);
    const gathered = await gatheredOf(READ);
    expect(carryOf).toHaveBeenCalledExactlyOnceWith(
      READ.context.deps,
      "/repo",
      PR,
    );
    expect(gatherChecks).toHaveBeenCalledWith(
      runner,
      "/repo",
      { repo: "corekraft/kore", pr: 42, carry: CARRY_ON, mergedResult: true },
      PR,
      ["reviewer-bot"],
    );
    expect(gathered.carry).toEqual(CARRY_ON);
  });

  it("gathers the same checks as before while verdict-carry is off", async () => {
    const gathered = await gatheredOf(READ);
    expect(gathered.carry).toEqual(CARRY_OFF);
    expect(gathered.base).toEqual(NO_REVIEW_COMMENT);
  });
});

const RELEASE = "infra/environments/nonprod/services/kore-web.release.json";
const SECOND = "infra/environments/prod/services/kore-api.release.json";
const changed = (path: string, deleted = false) =>
  ({ path, previousPath: path, deleted }) as ChangedFile;
const fail = (detail: string) => ({ result: "fail", detail });
const PASS = { result: "pass" } as const;
const BUMP = { api: API, repo: "corekraft/kore", headSha: PR.headSha };

describe("gatheredOf fills serviceFlagKey from each bump pull request's release file", () => {
  it("puts a fail with the refusal text when a changed release file is refused", async () => {
    vi.mocked(withManifestSides).mockResolvedValue([changed(RELEASE)]);
    vi.mocked(serviceFlagBumpCheck).mockResolvedValue("state keeps key a");
    const { base } = await gatheredOf(READ);
    expect(base.serviceFlagKey).toEqual(fail("state keeps key a"));
    expect(serviceFlagBumpCheck).toHaveBeenCalledExactlyOnceWith(BUMP, RELEASE);
  });

  it("puts a pass on the checks withLightReview returns when a changed release file is not refused", async () => {
    vi.mocked(withManifestSides).mockResolvedValue([changed(RELEASE)]);
    const reviewed: Checks = { ...NO_REVIEW_COMMENT, principlesReview: PASS };
    vi.mocked(withLightReview).mockReturnValue(reviewed);
    const { base } = await gatheredOf(READ);
    expect(base).toEqual({ ...reviewed, serviceFlagKey: PASS });
  });

  it("leaves serviceFlagKey absent, and reads no bump, when no release file changed", async () => {
    vi.mocked(withManifestSides).mockResolvedValue([changed("tools/a.ts")]);
    const { base } = await gatheredOf(READ);
    expect(base).not.toHaveProperty("serviceFlagKey");
    expect(serviceFlagBumpCheck).not.toHaveBeenCalled();
  });

  it("joins two refusals with a semicolon in one fail", async () => {
    const files = [changed(RELEASE), changed(SECOND)];
    vi.mocked(withManifestSides).mockResolvedValue(files);
    vi.mocked(serviceFlagBumpCheck)
      .mockResolvedValueOnce("keeps a")
      .mockResolvedValueOnce("keeps b");
    const { base } = await gatheredOf(READ);
    expect(base.serviceFlagKey).toEqual(fail("keeps a; keeps b"));
  });

  it("puts a fail with the error message when the bump check throws, and still returns", async () => {
    vi.mocked(withManifestSides).mockResolvedValue([changed(RELEASE)]);
    vi.mocked(serviceFlagBumpCheck).mockRejectedValue(new Error("gh failed"));
    const { base } = await gatheredOf(READ);
    expect(base.serviceFlagKey).toEqual(fail("gh failed"));
  });

  it("calls no bump check for a deleted release file", async () => {
    vi.mocked(withManifestSides).mockResolvedValue([changed(RELEASE, true)]);
    await gatheredOf(READ);
    expect(serviceFlagBumpCheck).not.toHaveBeenCalled();
  });
});
