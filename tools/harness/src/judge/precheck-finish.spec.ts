import { describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import type { ChangedFile } from "./diff.js";
import type { Declaration } from "./declaration.js";
import { withLiveRun } from "./live-run.js";
import type { Api } from "./manifest-source.js";
import { lightFields } from "./precheck-light.js";
import { finishReport, readyOf } from "./precheck-finish.js";
import { fakeDeps } from "./precheck-support.js";
import type { Checks } from "./checks.js";
import type { HostnameClaimReport } from "./hostname-claims.js";

vi.mock("./live-run.js");
vi.mock("./precheck-light.js");

const ROOT = "/repo";
const REPO = "corekraft/kore";
const API = vi.fn<Api>();
const FILES: ChangedFile[] = [];
const RAW_DIFF = "diff --git a/a.ts b/a.ts\n";
const DECLARED: Extract<Declaration, { ok: true }> = {
  ok: true,
  pattern: "expand-contract",
  idea: "#10",
  expandStep: undefined,
  noFlag: "No flag can hold a first install.",
  liveRun: "https://github.com/corekraft/kore/pull/42#issuecomment-9001",
};
const REPORT = {
  pr: 42,
  head: "abc1234def5678abc1234def5678abc1234def56",
  ok: true,
  unverified: ["gating not verified"],
};

const runner = { run: vi.fn<Runner["run"]>() };
const context: CommandContext = {
  json: false,
  options: {},
  deps: fakeDeps(runner),
};
const read = {
  context,
  root: ROOT,
  repo: REPO,
  api: API,
  declaration: DECLARED,
  files: FILES,
  rawDiff: RAW_DIFF,
};

function passThrough(): void {
  vi.mocked(withLiveRun).mockImplementation(
    async (_api, _repo, _declared, r) => r,
  );
}

const PASSING_CHECKS: Checks = {
  ci: { result: "pass" },
  coverage: { result: "pass" },
  principlesReview: { result: "pass" },
};
const NO_CLAIMS: HostnameClaimReport = {
  touches: false,
  behindBy: 0,
  refusals: [],
};
const MATCHED = { patternMatches: true };

describe("readyOf says whether a report is ready before its live run check", () => {
  it("is ready when the pattern matches, every check passes, no claim is refused and no release proof fails", () => {
    expect(readyOf(MATCHED, PASSING_CHECKS, NO_CLAIMS, undefined)).toBe(true);
  });

  it("is not ready when the pattern does not match the diff", () => {
    expect(
      readyOf({ patternMatches: false }, PASSING_CHECKS, NO_CLAIMS, undefined),
    ).toBe(false);
  });

  it("is not ready when a check is not passing", () => {
    const failing: Checks = {
      ...PASSING_CHECKS,
      coverage: { result: "fail", detail: "coverage fell" },
    };
    expect(readyOf(MATCHED, failing, NO_CLAIMS, undefined)).toBe(false);
  });

  it("is not ready when a hostname claim is refused", () => {
    const refused: HostnameClaimReport = {
      touches: true,
      behindBy: 0,
      refusals: ["app.example.test is claimed by another namespace"],
    };
    expect(readyOf(MATCHED, PASSING_CHECKS, refused, undefined)).toBe(false);
  });

  it("is not ready when the release proof fails", () => {
    expect(
      readyOf(MATCHED, PASSING_CHECKS, NO_CLAIMS, { result: "fail" }),
    ).toBe(false);
  });

  it("stays ready when the release proof is absent, since only a failure blocks", () => {
    expect(readyOf(MATCHED, PASSING_CHECKS, NO_CLAIMS, undefined)).toBe(true);
  });
});

describe("finishReport adds the light path fields and the live run check to a report", () => {
  it("adds the light path fields to the report, then gives the result to withLiveRun", async () => {
    vi.mocked(lightFields).mockResolvedValue({ light: true });
    passThrough();
    await finishReport(read, REPORT);
    expect(withLiveRun).toHaveBeenCalledWith(API, REPO, DECLARED, {
      ...REPORT,
      light: true,
    });
  });

  it("gives the light path the context, the root, the declaration, the changed files and the raw diff", async () => {
    vi.mocked(lightFields).mockResolvedValue({ light: true });
    passThrough();
    await finishReport(read, REPORT);
    expect(lightFields).toHaveBeenCalledWith(
      context,
      ROOT,
      DECLARED,
      FILES,
      RAW_DIFF,
    );
  });

  it("returns what withLiveRun returns, so a failed live run check keeps its not ready verdict", async () => {
    const failed = {
      ...REPORT,
      light: false,
      lightReasons: ["the light path flag is off"],
      ok: false,
      liveRun: { result: "fail" as const, detail: "no live run comment" },
    };
    vi.mocked(lightFields).mockResolvedValue({
      light: false,
      lightReasons: ["the light path flag is off"],
    });
    vi.mocked(withLiveRun).mockResolvedValue(failed);
    expect(await finishReport(read, REPORT)).toStrictEqual(failed);
  });
});
