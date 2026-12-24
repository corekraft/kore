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
import { trustOf } from "./trusted-comments.js";

vi.mock("./carry-option.js", () => ({ carryOf: vi.fn() }));
vi.mock("./checks-app.js");
vi.mock("./pr-read.js");
vi.mock("./trusted-comments.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./trusted-comments.js")>()),
  trustOf: vi.fn(),
}));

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
      {
        repo: REPO,
        pr: PR,
        carry: { base: "main", carryOn: false },
        trust: undefined,
      },
      PR_VIEW,
      REVIEWERS,
    );
  });

  it("returns the checks gatherAppChecks returns", async () => {
    const result = await readAppChecks(context(), TARGET);
    expect(result.checks).toEqual(CHECKS);
  });
});

describe("readAppChecks gives the app checks the trust of the flag", () => {
  const TRUST = { owner: "junners" };
  const CARRY = { base: "main", carryOn: false };

  it("gives gatherAppChecks the trust the flag names when marker-known-authors is on", async () => {
    vi.mocked(trustOf).mockResolvedValueOnce(TRUST);
    await readAppChecks(context(), TARGET);
    expect(gatherAppChecks).toHaveBeenCalledExactlyOnceWith(
      runner,
      ROOT,
      { repo: REPO, pr: PR, carry: CARRY, trust: TRUST },
      PR_VIEW,
      REVIEWERS,
    );
  });

  it("gives gatherAppChecks no trust when marker-known-authors is off", async () => {
    vi.mocked(trustOf).mockResolvedValueOnce(undefined);
    await readAppChecks(context(), TARGET);
    expect(gatherAppChecks).toHaveBeenCalledExactlyOnceWith(
      runner,
      ROOT,
      { repo: REPO, pr: PR, carry: CARRY, trust: undefined },
      PR_VIEW,
      REVIEWERS,
    );
  });
});

describe("readAppChecks prints the verdict notice once for a left-out verdict", () => {
  it("prints one line for a verdict from an outside account, as the precheck gather does", async () => {
    const outside = {
      author: "someone",
      type: "User",
      body: "principles-review: 1 violation",
      createdAt: "2026-12-24T00:00:00Z",
    };
    const stderr = vi.fn<(text: string) => void>();
    vi.mocked(trustOf).mockResolvedValue({ owner: "junners" });

    await readAppChecks(
      { ...context(), deps: { ...context().deps, stderr } },
      { ...TARGET, view: { ...PR_VIEW, comments: [outside] } },
    );

    expect(stderr).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("Left out 1 comment on PR #42"),
    );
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
