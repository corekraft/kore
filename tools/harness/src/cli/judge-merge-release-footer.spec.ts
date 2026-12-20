import { beforeEach, describe, expect, it, vi } from "vitest";
import { releaseFooterPattern } from "./judge-merge-footer.js";
import { mergeRelease } from "./judge-merge-release.js";
import { REPO, ROOT } from "./judge-command-support.js";
import { LABEL, releaseMerge } from "./judge-merge-release-support.js";

vi.mock("./judge-merge-footer.js", () => ({
  releaseFooterPattern: vi.fn(),
}));

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  activeReleaseRun: vi.fn(),
  apiFor: vi.fn(),
  readReleasePull: vi.fn(),
  releaseCheckGaps: vi.fn(),
  releaseContentProof: vi.fn(),
}));

beforeEach(() => {
  vi.resetAllMocks();
});

type Release = ReturnType<typeof releaseMerge>;

const errors = new WeakMap<Release, string>();

async function merge(release: Release): Promise<"merged" | "refused"> {
  try {
    await mergeRelease({
      context: release.context,
      root: ROOT,
      repo: REPO,
      pr: 42,
      head: "abc1234",
    });
    return "merged";
  } catch (error) {
    errors.set(release, (error as Error).message);
    return "refused";
  }
}

const errorOf = (release: Release): string => errors.get(release) ?? "";

describe("judge merge takes the release footer pattern for a release body with no footer", () => {
  it("refuses before it takes the label off when the body and the release footer declare no safety pattern, and names the pull request", async () => {
    const release = releaseMerge();
    release.run.mockResolvedValueOnce({
      code: 0,
      stdout: JSON.stringify({ body: "Adds the change." }),
      stderr: "",
    });
    vi.mocked(releaseFooterPattern).mockRejectedValueOnce(
      new Error("The pull-request-footer declares no safety pattern."),
    );

    expect(await merge(release)).toBe("refused");
    expect(release.log).toEqual([]);
    expect(release.github.labels).toEqual([LABEL]);
    expect(errorOf(release)).toMatch(
      /^PR #42 was not merged: The pull-request-footer declares no safety pattern\./,
    );
  });

  it("merges a release body with no footer under the release footer pattern, and says so on the squash commit", async () => {
    const release = releaseMerge();
    release.run.mockResolvedValueOnce({
      code: 0,
      stdout: JSON.stringify({ body: "Adds the change." }),
      stderr: "",
    });
    vi.mocked(releaseFooterPattern).mockResolvedValueOnce(
      "no-behaviour-change",
    );

    expect(await merge(release)).toBe("merged");
    expect(release.run.mock.calls).toContainEqual([
      "gh",
      expect.arrayContaining([
        "--body",
        "Adds the change.\n\nSafety-pattern: no-behaviour-change",
      ]),
      expect.anything(),
    ]);
  });
});
