import { describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import {
  castAudit,
  closingAudit,
  gatherChecks,
  hostnameClaims,
  lengthAudit,
  type Checks,
  type PrView,
} from "./checks.js";
import { parseDiff, type ChangedFile } from "./diff.js";
import type { Hints } from "./hints.js";
import { withLiveRun } from "./live-run.js";
import type { Declaration } from "./declaration.js";
import {
  declarationOf,
  frictionFields,
  hintsOf,
  verdictReport,
  withManifestSides,
  withMode,
} from "./precheck-pattern.js";
import { precheck } from "./precheck.js";
import { fakeDeps, NO_CLAIMS } from "./precheck-support.js";
import { apiFor, readDiff, readPr } from "./pr-read.js";
import { assess } from "./verdict.js";

vi.mock("./checks.js");
vi.mock("./diff.js");
vi.mock("./live-run.js");
vi.mock("./precheck-app.js");
vi.mock("./precheck-light.js");
vi.mock("./precheck-pattern.js");
vi.mock("./pr-read.js");
vi.mock("./verdict.js");

const ROOT = "/repo";
const REPO = "corekraft/kore";
const BASE = "base0000";
const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const REVIEWERS = ["reviewer-bot"];
const API = vi.fn<ReturnType<typeof apiFor>>();
const RAW_DIFF = "diff --git a/a.ts b/a.ts\n";
const LIVE_RUN_LINK =
  "https://github.com/corekraft/kore/pull/42#issuecomment-99";

const PR_VIEW: PrView = {
  baseSha: BASE,
  body: "No flag: The change adds no flag.",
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
const NO_FLAG_DECLARED: Declaration = {
  ok: true,
  pattern: "expand-contract",
  idea: "0196",
  expandStep: undefined,
  noFlag: "The change adds no flag.",
  liveRun: LIVE_RUN_LINK,
};
const LIVE_RUN_FAILED = {
  result: "fail" as const,
  detail: "The PR has a `No flag:` line and no `Live run:` line.",
};

const runner = { run: vi.fn<Runner["run"]>() };
const context = (): CommandContext => ({
  json: false,
  options: {},
  deps: fakeDeps(runner),
});
const run = () => precheck(context(), ROOT, REPO, 42, REVIEWERS);

function ready(): void {
  vi.mocked(readPr).mockResolvedValue(PR_VIEW);
  vi.mocked(declarationOf).mockResolvedValue(NO_FLAG_DECLARED);
  vi.mocked(readDiff).mockResolvedValue({ text: RAW_DIFF, local: false });
  vi.mocked(apiFor).mockReturnValue(API);
  vi.mocked(parseDiff).mockReturnValue(FILES);
  vi.mocked(withManifestSides).mockResolvedValue(FILES);
  vi.mocked(hintsOf).mockResolvedValue(HINTS);
  vi.mocked(withMode).mockImplementation((hints) => hints);
  vi.mocked(verdictReport).mockReturnValue({});
  vi.mocked(frictionFields).mockReturnValue({});
  vi.mocked(gatherChecks).mockResolvedValue(PASSING);
  vi.mocked(lengthAudit).mockResolvedValue([]);
  vi.mocked(castAudit).mockReturnValue([]);
  vi.mocked(closingAudit).mockReturnValue([]);
  vi.mocked(assess).mockReturnValue({
    patternMatches: true,
    clusterFacing: false,
    unverified: [],
  });
  vi.mocked(hostnameClaims).mockResolvedValue(NO_CLAIMS);
  vi.mocked(withLiveRun).mockImplementation(
    async (_api, _repo, _declaration, report) => report,
  );
}

describe("precheck hands a No flag change to the live run check", () => {
  it("gives the API, the repository, the declaration and the report to the live run check", async () => {
    ready();
    await run();
    expect(withLiveRun).toHaveBeenCalledWith(
      API,
      REPO,
      NO_FLAG_DECLARED,
      expect.objectContaining({ pr: 42, head: HEAD, ok: true }),
    );
  });

  it("returns the report the live run check returns, so a failed live run is not ok", async () => {
    ready();
    vi.mocked(withLiveRun).mockImplementation(
      async (_api, _repo, _declaration, report) => ({
        ...report,
        ok: false,
        liveRun: LIVE_RUN_FAILED,
      }),
    );
    expect(await run()).toMatchObject({
      pr: 42,
      ok: false,
      liveRun: LIVE_RUN_FAILED,
    });
  });
});
