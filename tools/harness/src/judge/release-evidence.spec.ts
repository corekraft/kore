import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Api } from "./manifest-source.js";
import { fakeDeps } from "./precheck-support.js";
import { releaseEvidence } from "./release-evidence.js";
import { gatherReleaseFacts } from "./release-gather.js";
import { readReleasePull } from "./release-gate.js";
import { releaseProofOn } from "./release-proof-flag.js";
import { proveRelease, type ReleaseFacts } from "./release-proof.js";

vi.mock("./release-gather.js");
vi.mock("./release-gate.js");
vi.mock("./release-proof-flag.js");
vi.mock("./release-proof.js");

const REPO = "corekraft/kore";
const PATHS = [".release-please-manifest.json", "CHANGELOG.md"];
const deps = fakeDeps({ run: vi.fn() });
const api = vi.fn<Api>();
const github = vi.fn(() => api);
const evidence = () => releaseEvidence(deps, github, REPO, 42, "head1");

beforeEach(() => {
  vi.resetAllMocks();
  github.mockReturnValue(api);
  vi.mocked(releaseProofOn).mockResolvedValue(true);
  vi.mocked(readReleasePull).mockResolvedValue({
    release: true,
    merged: false,
    labels: [],
  });
  vi.mocked(gatherReleaseFacts).mockResolvedValue({
    head: { sha: "head1" },
  } as ReleaseFacts);
  vi.mocked(proveRelease).mockReturnValue({ ok: true, paths: PATHS });
});

describe("releaseEvidence is the precheck's release content proof", () => {
  it("proves both files of a release pull request whose proof passes", async () => {
    expect(await evidence()).toEqual({
      check: { result: "pass", detail: PATHS.join(", ") },
      proven: PATHS,
    });
  });

  it("proves no file, and names the rule, when the proof fails", async () => {
    vi.mocked(proveRelease).mockReturnValue({
      ok: false,
      rule: 17,
      reason: "the title is wrong",
    });

    expect(await evidence()).toEqual({
      check: { result: "fail", detail: "rule 17: the title is wrong" },
      proven: [],
    });
  });

  it("proves no file when the head moved during the precheck", async () => {
    vi.mocked(gatherReleaseFacts).mockResolvedValue({
      head: { sha: "head2" },
    } as ReleaseFacts);

    expect(await evidence()).toEqual({
      check: {
        result: "fail",
        detail:
          "the head moved from head1 to head2 during the precheck; rerun it",
      },
      proven: [],
    });
    expect(proveRelease).not.toHaveBeenCalled();
  });

  it("says nothing, and reads nothing from GitHub, with the flag off", async () => {
    vi.mocked(releaseProofOn).mockResolvedValue(false);

    expect(await evidence()).toBeUndefined();
    expect(github).not.toHaveBeenCalled();
    expect(readReleasePull).not.toHaveBeenCalled();
    expect(gatherReleaseFacts).not.toHaveBeenCalled();
  });

  it("says nothing about a pull request that is not a release pull request", async () => {
    vi.mocked(readReleasePull).mockResolvedValue({
      release: false,
      merged: false,
      labels: [],
    });

    expect(await evidence()).toBeUndefined();
    expect(gatherReleaseFacts).not.toHaveBeenCalled();
  });
});
