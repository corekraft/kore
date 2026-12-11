import { describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import {
  castAudit,
  challengeOf,
  closingAudit,
  hostnameClaims,
  lengthAudit,
  type Checks,
  type PrView,
  type ReadWriter,
} from "./checks.js";
import { type Declaration } from "./declaration.js";
import { declarationOf } from "./declaration-gate.js";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type Hints } from "./hints.js";
import { flagSources, type Api } from "./manifest-source.js";
import { readChangeCommits } from "./change-authors.js";
import { precheck } from "./precheck.js";
import {
  frictionFields,
  hintsOf,
  releaseEvidence,
  verdictReport,
  withMode,
} from "./precheck-pattern.js";
import { gatheredOf } from "./precheck-checks.js";
import { fakeDeps, NO_CLAIMS } from "./precheck-support.js";
import { apiFor, readPr } from "./pr-read.js";
import { assess } from "./verdict.js";

vi.mock("./live-run.js", () => ({
  attachLiveRun: async (...[, , , report]: unknown[]) => report,
}));
vi.mock("./change-authors.js");
vi.mock("./checks.js");
vi.mock("./declaration-gate.js");
vi.mock("./diff.js");
vi.mock("./hints.js");
vi.mock("./manifest-source.js");
vi.mock("./pr-read.js");
vi.mock("./precheck-app.js");
vi.mock("./precheck-checks.js");
vi.mock("./precheck-pattern.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./precheck-pattern.js")>()),
  frictionFields: vi.fn(),
  hintsOf: vi.fn(),
  releaseEvidence: vi.fn(),
  verdictReport: vi.fn(),
  withMode: vi.fn(),
}));
vi.mock("./release-evidence.js");
vi.mock("./verdict.js");

const ROOT = "/repo";
const REPO = "corekraft/kore";
const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const REVIEWERS = ["reviewer-bot"];
const PR_VIEW: PrView = {
  baseSha: "base0000",
  body: "Safety pattern: activation",
  comments: [],
  headCommittedAt: undefined,
  headSha: HEAD,
  rollup: [],
};
const PASSING: Checks = {
  ci: { result: "pass" },
  scan: { result: "pass" },
  coverage: { result: "pass" },
  principlesReview: { result: "pass" },
};
const HINTS: Hints = { flags: [], flagPresentAndOff: true };
const FILES: ChangedFile[] = [];
const ACTIVATION: Declaration = {
  ok: true,
  pattern: "activation",
  idea: "#10",
  expandStep: undefined,
};
const MISSING = {
  result: "missing" as const,
  detail: "no challenger verdict for head abc1234d",
};
const WRITER: ReadWriter = () => undefined;

const runner = { run: vi.fn<Runner["run"]>() };
const context = (): CommandContext => ({
  json: false,
  options: {},
  deps: fakeDeps(runner),
});
const run = () =>
  precheck(context(), ROOT, REPO, 42, REVIEWERS, { readWriter: WRITER });

function ready(): void {
  vi.mocked(readPr).mockResolvedValue(PR_VIEW);
  vi.mocked(declarationOf).mockResolvedValue(ACTIVATION);
  vi.mocked(apiFor).mockReturnValue(vi.fn<Api>());
  vi.mocked(gatheredOf).mockResolvedValue({
    api: vi.fn<Api>(),
    files: FILES,
    base: PASSING,
    light: false,
  });
  vi.mocked(flagSources).mockResolvedValue({ overlays: [], constants: [] });
  vi.mocked(hintsFor).mockReturnValue(HINTS);
  vi.mocked(lengthAudit).mockResolvedValue([]);
  vi.mocked(castAudit).mockReturnValue([]);
  vi.mocked(closingAudit).mockReturnValue([]);
  vi.mocked(assess).mockReturnValue({
    patternMatches: true,
    clusterFacing: false,
    unverified: [],
  });
  vi.mocked(hostnameClaims).mockResolvedValue(NO_CLAIMS);
  vi.mocked(hintsOf).mockResolvedValue(HINTS);
  vi.mocked(withMode).mockReturnValue(HINTS);
  vi.mocked(verdictReport).mockReturnValue({});
  vi.mocked(frictionFields).mockReturnValue({});
  vi.mocked(releaseEvidence).mockResolvedValue(undefined);
}

describe("precheck asks for a challenger verdict on an activation or a judge change", () => {
  it("is not ready when the challenge finds no verdict, so the merge is held", async () => {
    ready();
    vi.mocked(challengeOf).mockResolvedValue({ lightChallenge: MISSING });
    const report = await run();
    expect(report.ok).toBe(false);
    expect(report.checks).toEqual({ ...PASSING, lightChallenge: MISSING });
  });

  it("is not ready when the challenger disagrees with the head, so the merge is held", async () => {
    ready();
    const disagreed = {
      result: "fail" as const,
      detail: "the challenger disagrees with head abc1234d",
    };
    vi.mocked(challengeOf).mockResolvedValue({ lightChallenge: disagreed });
    expect((await run()).ok).toBe(false);
  });

  it("is ready when the challenge finds a verdict that agrees with the head", async () => {
    ready();
    vi.mocked(challengeOf).mockResolvedValue({
      lightChallenge: { result: "pass" },
    });
    expect((await run()).ok).toBe(true);
  });

  it("is ready with no challenge check when the light-path flag is off, as before", async () => {
    ready();
    vi.mocked(challengeOf).mockResolvedValue({});
    const report = await run();
    expect(report.ok).toBe(true);
    expect(report.checks).toEqual(PASSING);
  });

  it("hands the challenge the path a change moved away from, so a move out of the judge still asks", async () => {
    ready();
    const moved = {
      path: "tools/harness/src/cli/moved.ts",
      previousPath: "tools/harness/src/judge/precheck.ts",
    } as ChangedFile;
    vi.mocked(gatheredOf).mockResolvedValue({
      api: vi.fn<Api>(),
      files: [moved],
      base: PASSING,
      light: false,
    });
    await run();
    expect(challengeOf).toHaveBeenCalledWith(
      expect.objectContaining({ paths: [moved.path, moved.previousPath] }),
    );
  });

  it("reads the commits of the pull request it judges when the challenge asks for them", async () => {
    ready();
    vi.mocked(challengeOf).mockResolvedValue({});
    await run();
    const [read] = vi.mocked(challengeOf).mock.calls[0] ?? [];
    await read?.readCommits();
    expect(readChangeCommits).toHaveBeenCalledWith(runner, {
      root: ROOT,
      repo: REPO,
      pr: 42,
    });
  });
});

describe("precheck hands the challenge the carry of the PR", () => {
  it("hands the challenge the carry the gather names, with git and the repository", async () => {
    ready();
    const carry = { base: "main", carryOn: true };
    vi.mocked(gatheredOf).mockResolvedValue({
      api: vi.fn<Api>(),
      files: FILES,
      base: PASSING,
      light: false,
      carry,
    });
    vi.mocked(challengeOf).mockResolvedValue({});
    await run();
    expect(challengeOf).toHaveBeenCalledWith(
      expect.objectContaining({
        carry: { ...carry, runner, repo: REPO },
      }),
    );
  });
});
