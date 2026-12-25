import { describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import { readAppFlags } from "./app-flag-declarations.js";
import {
  castAudit,
  closingAudit,
  hostnameClaims,
  lengthAudit,
  type Checks,
  type PrView,
} from "./checks.js";
import { parseDeclaration, type Declaration } from "./declaration.js";
import type { ChangedFile } from "./diff.js";
import {
  hintsFor,
  type BaseOverlay,
  type FlagConstant,
  type Hints,
} from "./hints.js";
import { flagSources, gateTextsOf, type Api } from "./manifest-source.js";
import { gatheredOf } from "./precheck-checks.js";
import { precheck } from "./precheck.js";
import { fakeDeps, NO_CLAIMS } from "./precheck-support.js";
import { readPr } from "./pr-read.js";
import { assess } from "./verdict.js";

vi.mock("./precheck-checks.js");
vi.mock("./live-run.js", () => ({
  attachLiveRun: async (...[, , , report]: unknown[]) => report,
}));
vi.mock("./app-flag-declarations.js");
vi.mock("./checks.js");
vi.mock("./declaration.js");
vi.mock("./hints.js");
vi.mock("./manifest-source.js");
vi.mock("./overlay-edit-sources.js", () => ({
  overlayEditGatesOf: vi.fn(async () => ({})),
}));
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
const GATE_TEXTS = {
  before: new Map<string, string>(),
  after: new Map<string, string>(),
};
const SHOP_REFUSAL = {
  flag: "shop.cart",
  environment: "nonprod",
  reason: "no",
  form: "undeclared" as const,
  file: "infra/environments/nonprod/flags/shop.json",
};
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
  vi.mocked(gatheredOf).mockResolvedValue({
    api: API,
    files: FILES,
    base: PASSING,
    light: false,
  });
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
}

describe("precheck gives a feature-flagged diff its base overlays and flag constants", () => {
  it("gives the declared pattern, the diff's files, the overlays and the constants at the base to the hints, then to the verdict", async () => {
    ready();
    vi.mocked(flagSources).mockResolvedValue({
      overlays: OVERLAYS,
      constants: CONSTANTS,
    });
    vi.mocked(gateTextsOf).mockResolvedValue(GATE_TEXTS);
    await run();
    expect(hintsFor).toHaveBeenCalledExactlyOnceWith(
      "feature-flagged",
      FILES,
      OVERLAYS,
      CONSTANTS,
      GATE_TEXTS,
    );
    expect(assess).toHaveBeenCalledExactlyOnceWith(
      "feature-flagged",
      { ...HINTS, upstreamMode: "audit", appFlagMode: "audit" },
      FILES,
      false,
      undefined,
    );
  });

  it("gives the app flag refusals to the hints while the local overlay has judge-app-flag-refusals on", async () => {
    ready();
    vi.mocked(flagSources).mockResolvedValue({
      overlays: [
        {
          environment: "local",
          features: { "judge-app-flag-refusals": true },
        },
      ],
      constants: CONSTANTS,
    });
    vi.mocked(gateTextsOf).mockResolvedValue(GATE_TEXTS);
    vi.mocked(readAppFlags).mockResolvedValue({
      off: [],
      refused: [SHOP_REFUSAL],
    });
    await run();
    expect(vi.mocked(hintsFor).mock.calls[0]?.[4]).toEqual({
      ...GATE_TEXTS,
      appFlagRefusals: [SHOP_REFUSAL],
    });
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
