import { describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import {
  castAudit,
  closingAudit,
  hostnameClaims,
  lengthAudit,
  parsePrView,
  type Checks,
  type PrView,
} from "./checks.js";
import { parseDeclaration, type Declaration } from "./declaration.js";
import { hintsFor, type Hints } from "./hints.js";
import { flagSources } from "./manifest-source.js";
import { summary } from "./precheck-summary.js";
import { gatheredOf } from "./precheck-checks.js";
import { precheck } from "./precheck.js";
import { fakeDeps, ghAnswering } from "./precheck-support.js";
import { assess } from "./verdict.js";

vi.mock("../marker-author/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../marker-author/index.js")>()),
  markerAuthorsOn: vi.fn(),
}));
vi.mock("./trusted-comments.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./trusted-comments.js")>()),
  trustOf: vi.fn(),
}));
vi.mock("./precheck-checks.js");
vi.mock("./live-run.js", () => ({
  attachLiveRun: async (...[, , , report]: unknown[]) => report,
}));
vi.mock("./checks.js");
vi.mock("./declaration.js");
vi.mock("./hints.js");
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
const CONTESTED =
  'infra/environments/local/services/portal.json: spec.hostnames[0] "login.kore.internal" is already claimed by infra/environments/local/services/login.json (service login in suborg platform)';

const runner = { run: vi.fn<Runner["run"]>() };
const context = (): CommandContext => ({
  json: false,
  options: {},
  deps: fakeDeps(runner),
});
const run = () => precheck(context(), "/repo", REPO, 42, ["reviewer-bot"]);

function ready(): void {
  runner.run.mockImplementation(ghAnswering(""));
  vi.mocked(parsePrView).mockReturnValue({
    baseSha: BASE,
    body: "Safety pattern: feature-flagged",
    comments: [],
    headCommittedAt: undefined,
    headSha: HEAD,
    rollup: [],
  } as PrView);
  vi.mocked(parseDeclaration).mockReturnValue({
    ok: true,
    pattern: "feature-flagged",
    idea: "#10",
    expandStep: undefined,
  } as Declaration);
  vi.mocked(gatheredOf).mockResolvedValue({
    api: vi.fn(),
    files: [],
    base: PASSING,
    light: false,
  });
  vi.mocked(flagSources).mockResolvedValue({ overlays: [], constants: [] });
  vi.mocked(hintsFor).mockReturnValue({} as Hints);
  vi.mocked(lengthAudit).mockResolvedValue([]);
  vi.mocked(castAudit).mockReturnValue([]);
  vi.mocked(closingAudit).mockReturnValue([]);
  vi.mocked(assess).mockReturnValue({
    patternMatches: true,
    clusterFacing: false,
    unverified: [],
  });
}

describe("precheck reads the hostname claims of the PR against main", () => {
  it("reads the claims between the base the PR named and its head", async () => {
    ready();
    vi.mocked(hostnameClaims).mockResolvedValue({
      touches: false,
      behindBy: 0,
      refusals: [],
    });
    await run();
    expect(hostnameClaims).toHaveBeenCalledWith(
      expect.objectContaining({ repo: REPO, mainSha: BASE, headSha: HEAD }),
    );
  });

  it("is not ready, and names the refusal, when a claim is contested", async () => {
    ready();
    vi.mocked(hostnameClaims).mockResolvedValue({
      touches: true,
      behindBy: 0,
      refusals: [CONTESTED],
    });
    const report = await run();
    expect(report.ok).toBe(false);
    expect(report.hostnames).toEqual({
      touches: true,
      behindBy: 0,
      refusals: [CONTESTED],
    });
    expect(summary(report)).toContain(CONTESTED);
  });

  it("is not ready, and says to update from main, when a stale PR touches hostnames", async () => {
    ready();
    vi.mocked(hostnameClaims).mockResolvedValue({
      touches: true,
      behindBy: 2,
      refusals: ["the PR is 2 commits behind main: update from main"],
    });
    const report = await run();
    expect(report.ok).toBe(false);
    expect(summary(report)).toContain("update from main");
  });

  it("is ready as before, carrying the claims it read, when every claim holds", async () => {
    ready();
    vi.mocked(hostnameClaims).mockResolvedValue({
      touches: true,
      behindBy: 0,
      refusals: [],
    });
    const report = await run();
    expect(report.ok).toBe(true);
    expect(report.hostnames).toEqual({
      touches: true,
      behindBy: 0,
      refusals: [],
    });
  });

  it("leaves the report as it was for a PR that touches no hostname", async () => {
    ready();
    vi.mocked(hostnameClaims).mockResolvedValue({
      touches: false,
      behindBy: 3,
      refusals: [],
    });
    const report = await run();
    expect(report.ok).toBe(true);
    expect(report).not.toHaveProperty("hostnames");
  });
});
