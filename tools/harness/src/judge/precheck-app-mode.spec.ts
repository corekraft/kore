import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import {
  castAudit,
  closingAudit,
  gatherChecks,
  gatherGuardrailChanges,
  hostnameClaims,
  lengthAudit,
  readIdentity,
  type Checks,
  type PrView,
} from "./checks.js";
import { gatherAppChecks } from "./checks-app.js";
import { REVIEWERS, view } from "./checks-support.js";
import { parseDiff } from "./diff.js";
import { flagSources, withManifestSides } from "./manifest-source.js";
import {
  declarationOf,
  frictionOf,
  hintsOf,
  parseDeclaration,
  type Declaration,
} from "./precheck-pattern.js";
import { readAppChecks } from "./precheck-app.js";
import { gatheredOf } from "./precheck-checks.js";
import { precheck } from "./precheck.js";
import { fakeDeps } from "./precheck-support.js";
import { readDiff, readPr } from "./pr-read.js";
import { assess } from "./verdict.js";

vi.mock("./live-run.js", () => ({
  attachLiveRun: async (...[, , , report]: unknown[]) => report,
}));
vi.mock("./checks.js");
vi.mock("./checks-app.js");
vi.mock("./diff.js");
vi.mock("./manifest-source.js");
vi.mock("./precheck-app.js");
vi.mock("./precheck-checks.js");
vi.mock("./precheck-light.js");
vi.mock("./precheck-pattern.js");
vi.mock("./pr-read.js");
vi.mock("./verdict.js");

const ROOT = "/repo";
const REPO = "corekraft/kore";
const PR = 42;
const NO_BEHAVIOUR = "Safety pattern: no-behaviour-change";
const NOTE = "full run: full.yml not on the default branch yet";
const PASS = { result: "pass" } as const;
const APP_CHECKS: Checks = {
  ci: PASS,
  coverage: PASS,
  principlesReview: PASS,
};
const PR_VIEW: PrView = view({ body: NO_BEHAVIOUR });
const DECLARED: Declaration = {
  ok: true,
  pattern: "no-behaviour-change",
  idea: undefined,
  expandStep: undefined,
};

const runner = { run: vi.fn<Runner["run"]>() };
const context = (): CommandContext => ({
  json: false,
  options: {},
  deps: fakeDeps(runner),
});
const app = (ctx = context()) =>
  precheck(ctx, ROOT, REPO, PR, REVIEWERS, { app: true });

function ready(): void {
  vi.mocked(readPr).mockResolvedValue(PR_VIEW);
  vi.mocked(parseDeclaration).mockReturnValue(DECLARED);
  vi.mocked(frictionOf).mockReturnValue([]);
  vi.mocked(readAppChecks).mockResolvedValue({
    checks: APP_CHECKS,
    unverified: [],
  });
}

beforeEach(() => {
  runner.run.mockReset();
  vi.mocked(readPr).mockReset();
  vi.mocked(parseDeclaration).mockReset();
  vi.mocked(frictionOf).mockReset();
  vi.mocked(readAppChecks).mockReset();
  vi.mocked(readDiff).mockReset();
  vi.mocked(declarationOf).mockReset();
  vi.mocked(gatherChecks).mockReset();
  vi.mocked(gatherAppChecks).mockReset();
  vi.mocked(parseDiff).mockReset();
  vi.mocked(withManifestSides).mockReset();
  vi.mocked(hintsOf).mockReset();
  vi.mocked(readIdentity).mockReset();
  vi.mocked(hostnameClaims).mockReset();
  vi.mocked(gatherGuardrailChanges).mockReset();
  vi.mocked(lengthAudit).mockReset();
  vi.mocked(castAudit).mockReset();
  vi.mocked(closingAudit).mockReset();
  vi.mocked(assess).mockReset();
  vi.mocked(flagSources).mockReset();
  ready();
});

describe("precheck in app mode is ready from the declaration and the app checks", () => {
  it("is ok, with patternMatches true and the declared pattern, when the declaration and the checks pass", async () => {
    expect(await app()).toEqual({
      pr: PR,
      head: PR_VIEW.headSha,
      reviewers: REVIEWERS,
      ok: true,
      pattern: "no-behaviour-change",
      idea: undefined,
      declaration: { ok: true },
      checks: APP_CHECKS,
      patternMatches: true,
      unverified: [],
    });
  });

  it("reports no scan key, because the app checks carry none", async () => {
    const report = await app();
    expect(Object.keys(report.checks ?? {})).not.toContain("scan");
  });

  it("passes the target to readAppChecks with the context, root, repo, pr, reviewers and view", async () => {
    const ctx = context();
    await app(ctx);
    expect(readAppChecks).toHaveBeenCalledExactlyOnceWith(ctx, {
      root: ROOT,
      repo: REPO,
      pr: PR,
      reviewers: REVIEWERS,
      view: PR_VIEW,
    });
  });

  it("keeps the unverified notes readAppChecks returns", async () => {
    vi.mocked(readAppChecks).mockResolvedValueOnce({
      checks: APP_CHECKS,
      unverified: [NOTE],
    });
    expect((await app()).unverified).toEqual([NOTE]);
  });
});

describe("precheck in app mode reads no platform input", () => {
  it("runs no declaration read, no diff comparison, no platform check and no kore read", async () => {
    await app();
    expect(declarationOf).not.toHaveBeenCalled();
    expect(readDiff).not.toHaveBeenCalled();
    expect(gatherChecks).not.toHaveBeenCalled();
    expect(gatheredOf).not.toHaveBeenCalled();
    expect(gatherAppChecks).not.toHaveBeenCalled();
    expect(parseDiff).not.toHaveBeenCalled();
    expect(withManifestSides).not.toHaveBeenCalled();
    expect(hintsOf).not.toHaveBeenCalled();
    expect(readIdentity).not.toHaveBeenCalled();
    expect(hostnameClaims).not.toHaveBeenCalled();
    expect(gatherGuardrailChanges).not.toHaveBeenCalled();
    expect(lengthAudit).not.toHaveBeenCalled();
    expect(castAudit).not.toHaveBeenCalled();
    expect(closingAudit).not.toHaveBeenCalled();
    expect(assess).not.toHaveBeenCalled();
    expect(flagSources).not.toHaveBeenCalled();
  });

  it.each(["feature-flagged", "none"] as const)(
    "reads no flag source for a %s declaration",
    async (pattern) => {
      vi.mocked(parseDeclaration).mockReturnValue({ ...DECLARED, pattern });
      await app();
      expect(flagSources).not.toHaveBeenCalled();
      expect(readAppChecks).toHaveBeenCalledOnce();
    },
  );
});

describe("precheck in app mode refuses an invalid declaration as platform mode does", () => {
  it("is not ok, gives the declaration reason, and reads no app check", async () => {
    vi.mocked(parseDeclaration).mockReturnValue({
      ok: false,
      reason: 'Unknown safety pattern "nope".',
    });
    expect(await app()).toEqual({
      pr: PR,
      ok: false,
      reviewers: REVIEWERS,
      pattern: undefined,
      idea: undefined,
      declaration: { ok: false, reason: 'Unknown safety pattern "nope".' },
    });
    expect(readAppChecks).not.toHaveBeenCalled();
  });
});

describe("precheck in app mode refuses staged-release, whose release file is kore's own", () => {
  it("is not ok, names the pattern, and reads no app check", async () => {
    vi.mocked(parseDeclaration).mockReturnValue({
      ...DECLARED,
      pattern: "staged-release",
    });
    expect(await app()).toMatchObject({
      ok: false,
      declaration: {
        ok: false,
        reason: expect.stringContaining("staged-release"),
      },
    });
    expect(readAppChecks).not.toHaveBeenCalled();
  });
});

describe("precheck in app mode reports the checks readAppChecks returns", () => {
  it("is not ok when an app check fails, with that check's result", async () => {
    vi.mocked(readAppChecks).mockResolvedValueOnce({
      checks: { ...APP_CHECKS, ci: { result: "missing" } },
      unverified: [],
    });
    const report = await app();
    expect(report.ok).toBe(false);
    expect(report.checks?.ci.result).toBe("missing");
  });

  it("keeps the absent-workflow note in unverified, and that note does not block", async () => {
    vi.mocked(readAppChecks).mockResolvedValueOnce({
      checks: APP_CHECKS,
      unverified: [NOTE],
    });
    const report = await app();
    expect(report.ok).toBe(true);
    expect(report.unverified).toContainEqual(NOTE);
  });
});
