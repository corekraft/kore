import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import { carryOf } from "./carry-option.js";
import { gatherAppChecks } from "./checks-app.js";
import type { Checks } from "./checks.js";
import { REVIEWERS, view } from "./checks-support.js";
import { fakeDeps } from "./precheck-support.js";
import {
  APP_UNVERIFIED,
  readAppChecks,
  type AppTarget,
} from "./precheck-app.js";
import { readDiff } from "./pr-read.js";

vi.mock("./carry-option.js", () => ({ carryOf: vi.fn() }));
vi.mock("./checks-app.js");
vi.mock("./pr-read.js");

const ROOT = "/repo";
const REPO = "corekraft/kore";
const PR = 42;
const NOTE = "full run: full.yml not on the default branch yet";
const PASS = { result: "pass" } as const;
const CHECKS: Checks = {
  ci: PASS,
  coverage: PASS,
  principlesReview: PASS,
};
const PR_VIEW = view({ body: "Safety pattern: no-behaviour-change" });
const TARGET: AppTarget = {
  root: ROOT,
  repo: REPO,
  pr: PR,
  reviewers: REVIEWERS,
  view: PR_VIEW,
};

const runner = { run: vi.fn<Runner["run"]>() };
const context = (): CommandContext => ({
  json: false,
  options: {},
  deps: fakeDeps(runner),
});

beforeEach(() => {
  vi.mocked(readDiff).mockReset();
  vi.mocked(gatherAppChecks).mockReset();
  vi.mocked(readDiff).mockResolvedValue({ text: "", local: false });
  vi.mocked(carryOf).mockResolvedValue({ base: "main", carryOn: false });
  vi.mocked(gatherAppChecks).mockResolvedValue({
    checks: CHECKS,
    unverified: [],
  });
});

describe("readAppChecks reads the pull request diff once", () => {
  it("reads the diff with the context, the root, the repo, the pr and the view", async () => {
    const ctx = context();
    await readAppChecks(ctx, TARGET);
    expect(readDiff).toHaveBeenCalledExactlyOnceWith(
      ctx,
      ROOT,
      REPO,
      PR,
      PR_VIEW,
    );
  });

  it("rethrows a failed diff read and gathers no app check", async () => {
    vi.mocked(readDiff).mockRejectedValueOnce(new Error("gh: HTTP 502"));
    await expect(readAppChecks(context(), TARGET)).rejects.toThrow(
      "gh: HTTP 502",
    );
    expect(gatherAppChecks).not.toHaveBeenCalled();
  });
});

describe("readAppChecks gathers the app checks for the pull request", () => {
  it("gathers them with the runner from the context, the root, the repo and pr, the view and the reviewers", async () => {
    await readAppChecks(context(), TARGET);
    expect(gatherAppChecks).toHaveBeenCalledExactlyOnceWith(
      runner,
      ROOT,
      { repo: REPO, pr: PR, carry: { base: "main", carryOn: false } },
      PR_VIEW,
      REVIEWERS,
    );
  });

  it("gathers them with the carry of the PR while verdict-carry is on", async () => {
    vi.mocked(carryOf).mockResolvedValue({ base: "main", carryOn: true });
    await readAppChecks(context(), TARGET);
    expect(carryOf).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      ROOT,
      PR_VIEW,
    );
    expect(gatherAppChecks).toHaveBeenCalledWith(
      runner,
      ROOT,
      expect.objectContaining({ carry: { base: "main", carryOn: true } }),
      PR_VIEW,
      REVIEWERS,
    );
  });

  it("returns the checks gatherAppChecks returns", async () => {
    const result = await readAppChecks(context(), TARGET);
    expect(result.checks).toEqual(CHECKS);
  });
});

describe("readAppChecks names the diff comparison it does not make", () => {
  it("lists only the unverified diff note when gatherAppChecks adds none", async () => {
    const result = await readAppChecks(context(), TARGET);
    expect(result.unverified).toEqual([APP_UNVERIFIED]);
  });

  it("keeps each note gatherAppChecks returns after the diff note", async () => {
    vi.mocked(gatherAppChecks).mockResolvedValueOnce({
      checks: CHECKS,
      unverified: [NOTE],
    });
    const result = await readAppChecks(context(), TARGET);
    expect(result.unverified).toEqual([APP_UNVERIFIED, NOTE]);
  });
});
