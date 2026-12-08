import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { job, type PrView } from "./checks.js";
import type { Api } from "./manifest-source.js";
import { readPr } from "./pr-read.js";
import { gatherReleaseFacts } from "./release-gather.js";
import {
  readReleasePull,
  releaseCheckGaps,
  releaseContentProof,
} from "./release-gate.js";
import { proveRelease, type ReleaseFacts } from "./release-proof.js";

vi.mock("./checks.js");
vi.mock("./pr-read.js");
vi.mock("./release-gather.js");
vi.mock("./release-proof.js");

const REPO = "corekraft/kore";
const api = vi.fn<Api>();

const pullWith = (change: Record<string, unknown>) =>
  JSON.stringify({
    headRef: "release-please--branches--main",
    headRepo: REPO,
    merged: false,
    labels: ["autorelease: pending"],
    ...change,
  });

beforeEach(() => {
  vi.resetAllMocks();
});

describe("readReleasePull knows a release pull request by its head", () => {
  it("is one when the head is the release branch of this repository", async () => {
    api.mockResolvedValue(pullWith({}));

    expect(await readReleasePull(api, REPO, 42)).toEqual({
      release: true,
      merged: false,
      labels: ["autorelease: pending"],
    });
    expect(api).toHaveBeenCalledWith([
      "api",
      `repos/${REPO}/pulls/42`,
      "--jq",
      "{headRef:.head.ref,headRepo:.head.repo.full_name,merged,labels:[.labels[].name]}",
    ]);
  });

  it.each([
    ["another branch", { headRef: "feat/x" }],
    ["the same branch name in a fork", { headRepo: "someone/kore" }],
    ["a deleted fork", { headRepo: null }],
  ])("is not one for %s", async (_name, change) => {
    api.mockResolvedValue(pullWith(change));

    expect((await readReleasePull(api, REPO, 42)).release).toBe(false);
  });
});

const view = { headSha: "head1" } as PrView;
const context = {} as CommandContext;
const gaps = () => releaseCheckGaps(context, "/repo", REPO, 42, "head1");

describe("releaseCheckGaps wants check, scan and integration on the head", () => {
  beforeEach(() => {
    vi.mocked(readPr).mockResolvedValue(view);
    vi.mocked(job).mockReturnValue({ result: "pass" });
  });

  it("reports no gap when the three succeeded", async () => {
    expect(await gaps()).toEqual([]);
    expect(vi.mocked(job).mock.calls.map(([, name]) => name)).toEqual([
      "check",
      "scan",
      "integration",
    ]);
    expect(readPr).toHaveBeenCalledWith(
      context,
      "/repo",
      REPO,
      42,
      "harness judge merge 42",
    );
  });

  it.each(["check", "scan", "integration"])(
    "names %s when it did not succeed",
    async (name) => {
      vi.mocked(job).mockImplementation((_view, asked) =>
        asked === name
          ? { result: "missing", detail: `no "${asked}" check on the PR` }
          : { result: "pass" },
      );

      expect(await gaps()).toEqual([`no "${name}" check on the PR`]);
    },
  );

  it("reads no check of another head", async () => {
    vi.mocked(readPr).mockResolvedValue({ ...view, headSha: "head2" });

    expect(await gaps()).toEqual(["the head moved to head2"]);
    expect(job).not.toHaveBeenCalled();
  });
});

describe("releaseContentProof proves the pull request as GitHub holds it now", () => {
  it("proves the facts it gathers", async () => {
    const facts = {} as ReleaseFacts;
    vi.mocked(gatherReleaseFacts).mockResolvedValue(facts);
    vi.mocked(proveRelease).mockReturnValue({ ok: true, paths: ["a"] });

    expect(await releaseContentProof(api, REPO, 42)).toEqual({
      ok: true,
      paths: ["a"],
    });
    expect(gatherReleaseFacts).toHaveBeenCalledWith(api, REPO, 42);
    expect(proveRelease).toHaveBeenCalledWith(facts);
  });
});
