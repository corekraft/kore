import { describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import {
  castAudit,
  closingAudit,
  gatherChecks,
  hostnameClaims,
  lengthAudit,
  readIdentity,
  parsePrView,
  type Checks,
  type PrView,
} from "./checks.js";
import { parseDeclaration, type Declaration } from "./declaration.js";
import { parseDiff } from "./diff.js";
import { hintsFor, type Hints } from "./hints.js";
import { withManifestSides } from "./manifest-source.js";
import { precheck } from "./precheck.js";
import { fakeDeps } from "./precheck-support.js";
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
vi.mock("./verdict.js");

const REPO = "corekraft/kore";
const BASE = "main-tip";
const HEAD = "pr-head";
const PASSING: Checks = {
  ci: { result: "pass" },
  scan: { result: "pass" },
  coverage: { result: "pass" },
  principlesReview: { result: "pass" },
};
const runner = { run: vi.fn<Runner["run"]>() };
const context = (): CommandContext => ({
  json: false,
  options: {},
  deps: fakeDeps(runner),
});
const run = () => precheck(context(), "/repo", REPO, 42, ["reviewer-bot"]);

function ready(): void {
  runner.run.mockResolvedValue({ stdout: "", stderr: "", code: 0 });
  vi.mocked(parsePrView).mockReturnValue({
    baseSha: BASE,
    body: "Safety pattern: no-behaviour-change",
    comments: [],
    headCommittedAt: undefined,
    headSha: HEAD,
    rollup: [],
  } as PrView);
  vi.mocked(parseDeclaration).mockReturnValue({
    ok: true,
    pattern: "no-behaviour-change",
    idea: "#10",
    expandStep: undefined,
  } as Declaration);
  vi.mocked(parseDiff).mockReturnValue([]);
  vi.mocked(withManifestSides).mockResolvedValue([]);
  vi.mocked(hintsFor).mockReturnValue({} as Hints);
  vi.mocked(gatherChecks).mockResolvedValue(PASSING);
  vi.mocked(lengthAudit).mockResolvedValue([]);
  vi.mocked(hostnameClaims).mockResolvedValue({
    touches: false,
    behindBy: 0,
    refusals: [],
  });
  vi.mocked(castAudit).mockReturnValue([]);
  vi.mocked(closingAudit).mockReturnValue([]);
  vi.mocked(assess).mockReturnValue({
    patternMatches: true,
    clusterFacing: false,
    unverified: [],
  });
}

describe("precheck gives the verdict the paths the identity check proved", () => {
  it("runs the identity check between the PR's base and head and hands its proven paths to assess", async () => {
    ready();
    const proven = new Set(["apps/a.yaml"]);
    vi.mocked(readIdentity).mockResolvedValue(proven);
    await run();
    expect(readIdentity).toHaveBeenCalledWith(
      expect.objectContaining({
        root: "/repo",
        pattern: "no-behaviour-change",
      }),
      expect.objectContaining({ baseSha: BASE, headSha: HEAD }),
      [],
      expect.any(Function),
    );
    expect(assess).toHaveBeenCalledExactlyOnceWith(
      "no-behaviour-change",
      {},
      [],
      false,
      proven,
    );
  });

  it("records an unavailable identity check as an unverified finding", async () => {
    ready();
    vi.mocked(readIdentity).mockImplementation(
      (_run, _range, _files, unavailable) => {
        unavailable("identity check unavailable: output is not JSON; fix it");
        return Promise.resolve(new Set());
      },
    );
    const report = await run();
    expect(report.unverified).toContain(
      "identity check unavailable: output is not JSON; fix it",
    );
  });
});
