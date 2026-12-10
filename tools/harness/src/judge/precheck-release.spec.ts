import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import {
  castAudit,
  closingAudit,
  gatherChecks,
  hostnameClaims,
  lengthAudit,
  readIdentity,
  type Checks,
  type PrView,
} from "./checks.js";
import { parseDiff } from "./diff.js";
import { withManifestSides } from "./manifest-source.js";
import {
  declarationOf,
  frictionOf,
  hintsOf,
  releaseEvidence,
  type Hints,
  type Pattern,
} from "./precheck-pattern.js";
import { precheck } from "./precheck.js";
import { fakeDeps, NO_CLAIMS } from "./precheck-support.js";
import { apiFor, readDiff, readPr } from "./pr-read.js";
import { assess } from "./verdict.js";

vi.mock("./precheck-light.js");
vi.mock("./checks.js");
vi.mock("./diff.js");
vi.mock("./live-run.js", () => ({
  withLiveRun: (
    _api: unknown,
    _repo: unknown,
    _declaration: unknown,
    report: unknown,
  ) => report,
}));
vi.mock("./manifest-source.js");
vi.mock("./pr-read.js");
vi.mock("./precheck-pattern.js");
vi.mock("./verdict.js");

const REPO = "corekraft/kore";
const HEAD = "head1";
const API = vi.fn();
const PATHS = [".release-please-manifest.json", "CHANGELOG.md"];
const PASSING: Checks = {
  ci: { result: "pass" },
  scan: { result: "pass" },
  coverage: { result: "pass" },
  principlesReview: { result: "pass" },
};
const PASSED = { result: "pass", detail: PATHS.join(", ") } as const;
const FAILED = { result: "fail", detail: "rule 17: the title" } as const;

const deps = fakeDeps({ run: vi.fn<Runner["run"]>() });
const context: CommandContext = { json: false, options: {}, deps };
const run = () => precheck(context, "/repo", REPO, 42, ["reviewer-bot"]);

function declares(pattern: Pattern): void {
  vi.mocked(declarationOf).mockResolvedValue({
    ok: true,
    pattern,
    idea: undefined,
    expandStep: undefined,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  declares("no-behaviour-change");
  vi.mocked(readPr).mockResolvedValue({
    baseSha: "base1",
    body: "",
    headSha: HEAD,
  } as PrView);
  vi.mocked(readDiff).mockResolvedValue({ text: "", local: true });
  vi.mocked(apiFor).mockReturnValue(API);
  vi.mocked(parseDiff).mockReturnValue([]);
  vi.mocked(withManifestSides).mockResolvedValue([]);
  vi.mocked(hintsOf).mockResolvedValue({} as Hints);
  vi.mocked(frictionOf).mockReturnValue([]);
  vi.mocked(gatherChecks).mockResolvedValue(PASSING);
  vi.mocked(lengthAudit).mockResolvedValue([]);
  vi.mocked(castAudit).mockReturnValue([]);
  vi.mocked(closingAudit).mockReturnValue([]);
  vi.mocked(hostnameClaims).mockResolvedValue(NO_CLAIMS);
  vi.mocked(readIdentity).mockResolvedValue(new Set(["a.yaml"]));
  vi.mocked(assess).mockReturnValue({
    patternMatches: true,
    clusterFacing: false,
    unverified: [],
  });
});

const provenForVerdict = () => [
  ...(vi.mocked(assess).mock.calls[0]?.[4] ?? []),
];

describe("precheck of a release pull request", () => {
  it("marks both release files as proven when the proof passes, beside what identity-check proved", async () => {
    vi.mocked(releaseEvidence).mockResolvedValue({
      check: PASSED,
      proven: PATHS,
    });

    expect(await run()).toMatchObject({ ok: true, releaseProof: PASSED });
    expect(provenForVerdict()).toEqual(["a.yaml", ...PATHS]);
  });

  it("asks GitHub itself for the proof of the head it read, never the local clone", async () => {
    await run();

    expect(releaseEvidence).toHaveBeenCalledWith(
      deps,
      expect.any(Function),
      REPO,
      42,
      HEAD,
    );
    vi.mocked(apiFor).mockClear();
    vi.mocked(releaseEvidence).mock.calls[0]?.[1]();
    expect(apiFor).toHaveBeenCalledWith(context, "/repo", REPO, 42, false);
  });

  it.each(["no-behaviour-change", "feature-flagged"] as const)(
    "refuses a failing proof under %s, even when the pattern matches and every check passes",
    async (pattern) => {
      declares(pattern);
      vi.mocked(releaseEvidence).mockResolvedValue({
        check: FAILED,
        proven: [],
      });

      expect(await run()).toMatchObject({ ok: false, releaseProof: FAILED });
      expect(provenForVerdict()).toEqual(["a.yaml"]);
    },
  );

  it("marks no file as proven for another pattern, even with a passing proof", async () => {
    declares("feature-flagged");
    vi.mocked(releaseEvidence).mockResolvedValue({
      check: PASSED,
      proven: PATHS,
    });

    await run();
    expect(provenForVerdict()).toEqual(["a.yaml"]);
  });

  it("reports as before when there is no release evidence", async () => {
    expect(await run()).not.toHaveProperty("releaseProof");
    expect(provenForVerdict()).toEqual(["a.yaml"]);
  });
});
