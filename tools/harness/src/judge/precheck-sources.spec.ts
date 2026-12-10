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
import { parseDeclaration, type Declaration } from "./declaration.js";
import { parseDiff, type ChangedFile } from "./diff.js";
import {
  hintsFor,
  type BaseOverlay,
  type FlagConstant,
  type Hints,
} from "./hints.js";
import { flagSources, withManifestSides, type Api } from "./manifest-source.js";
import { precheck } from "./precheck.js";
import { fakeDeps, NO_CLAIMS } from "./precheck-support.js";
import { apiFor, readDiff, readPr } from "./pr-read.js";
import { assess } from "./verdict.js";

vi.mock("./precheck-light.js");
vi.mock("./checks.js");
vi.mock("./declaration.js");
vi.mock("./diff.js");
vi.mock("./hints.js");
vi.mock("./live-run.js", () => ({
  withLiveRun: (
    _api: unknown,
    _repo: unknown,
    _declaration: unknown,
    report: unknown,
  ) => report,
}));
vi.mock("./manifest-source.js");
vi.mock("./release-evidence.js");
vi.mock("./pr-read.js");
vi.mock("./verdict.js");

const API = vi.fn<Api>();
const ROOT = "/repo";
const REPO = "corekraft/kore";
const BASE = "base0000";
const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const PR_VIEW: PrView = {
  baseSha: BASE,
  body: "Safety pattern: feature-flagged",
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
const OVERLAYS: BaseOverlay[] = [{ environment: "vps", features: {} }];
const CONSTANTS: FlagConstant[] = [{ name: "pruneFlag", flag: "prune" }];
const DECLARED: Declaration = {
  ok: true,
  pattern: "feature-flagged",
  idea: "#10",
  expandStep: undefined,
};
const DECLARED_OTHER: Declaration = {
  ok: true,
  pattern: "no-behaviour-change",
  idea: "#10",
  expandStep: undefined,
};

const runner = { run: vi.fn<Runner["run"]>() };
const context = (): CommandContext => ({
  json: false,
  options: {},
  deps: fakeDeps(runner),
});
const run = () => precheck(context(), ROOT, REPO, 42, ["reviewer-bot"]);

function ready(declared: Declaration = DECLARED): void {
  vi.mocked(readPr).mockResolvedValue(PR_VIEW);
  vi.mocked(parseDeclaration).mockReturnValue(declared);
  vi.mocked(readDiff).mockResolvedValue({ text: "", local: false });
  vi.mocked(parseDiff).mockReturnValue(FILES);
  vi.mocked(withManifestSides).mockResolvedValue(FILES);
  vi.mocked(hintsFor).mockReturnValue(HINTS);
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
  vi.mocked(apiFor).mockReturnValue(API);
}

describe("precheck gives a feature-flagged diff its base overlays and flag constants", () => {
  it("gives the declared pattern, the diff's files, the overlays and the constants at the base to the hints, then to the verdict", async () => {
    ready();
    vi.mocked(flagSources).mockResolvedValue({
      overlays: OVERLAYS,
      constants: CONSTANTS,
    });
    await run();
    expect(hintsFor).toHaveBeenCalledExactlyOnceWith(
      "feature-flagged",
      FILES,
      OVERLAYS,
      CONSTANTS,
      undefined,
    );
    expect(assess).toHaveBeenCalledExactlyOnceWith(
      "feature-flagged",
      { ...HINTS, upstreamMode: "audit" },
      FILES,
      false,
      undefined,
    );
  });

  it("reads no flag source for a pattern other than feature-flagged", async () => {
    ready(DECLARED_OTHER);
    await run();
    expect(flagSources).not.toHaveBeenCalled();
    expect(hintsFor).toHaveBeenCalledExactlyOnceWith(
      "no-behaviour-change",
      FILES,
      [],
      [],
      expect.anything(),
    );
  });
});
