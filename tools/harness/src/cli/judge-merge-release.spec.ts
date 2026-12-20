import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activeReleaseRun,
  readReleasePull,
  releaseCheckGaps,
  releaseContentProof,
} from "../judge/index.js";
import { mergeRelease, refuseMerged } from "./judge-merge-release.js";
import { DECLARED_BODY, REPO, ROOT } from "./judge-command-support.js";
import { LABEL, RECORD, releaseMerge } from "./judge-merge-release-support.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  activeReleaseRun: vi.fn(),
  apiFor: vi.fn(),
  readReleasePull: vi.fn(),
  releaseCheckGaps: vi.fn(),
  releaseContentProof: vi.fn(),
}));

const WARNING =
  "A release run that finds this label off opens a second release pull request. Do not merge it.";
const ADD = `gh pr edit 42 --add-label "${LABEL}"`;
const DISPATCH = "gh workflow run release.yaml --ref main";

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

function unreadableAfterTheCall(release: Release): void {
  release.mergeFails({ merged: false });
  vi.mocked(readReleasePull)
    .mockResolvedValueOnce({ release: true, merged: false, labels: [LABEL] })
    .mockRejectedValue(new Error("HTTP 502"));
}

describe("judge merge holds the pending label across a release merge", () => {
  it("takes the label off, merges the pinned head, proves the merged pull request, then puts the label back", async () => {
    const release = releaseMerge();

    expect(await merge(release)).toBe("merged");
    expect(release.log).toEqual([
      "--remove-label",
      "merge",
      "proof",
      "--add-label",
    ]);
    expect(release.run.mock.calls.map(([, args]) => args)).toEqual([
      ["pr", "view", "42", "--repo", REPO, "--json", "body"],
      ["pr", "edit", "42", "--repo", REPO, "--remove-label", LABEL],
      [
        "pr",
        "merge",
        "42",
        "--repo",
        REPO,
        "--squash",
        "--body",
        `${DECLARED_BODY}\n\nSafety-pattern: feature-flagged`,
        "--match-head-commit",
        "abc1234",
      ],
      ["pr", "edit", "42", "--repo", REPO, "--add-label", LABEL],
    ]);
    expect(releaseCheckGaps).toHaveBeenCalledWith(
      release.context,
      ROOT,
      REPO,
      42,
      "abc1234",
    );
  });

  it("puts the label back after a failed merge call that left the pull request open", async () => {
    const release = releaseMerge();
    release.mergeFails({ merged: false });

    expect(await merge(release)).toBe("refused");
    expect(release.log).toEqual(["--remove-label", "merge", "--add-label"]);
    expect(release.github.labels).toEqual([LABEL]);
    expect(errorOf(release)).toContain(
      "gh pr merge failed for PR #42: GitHub said no",
    );
    expect(errorOf(release)).not.toContain(WARNING);
    expect(errorOf(release)).not.toMatch(/update-branch|origin\/main/);
  });

  it("proves the merged pull request before the label comes back when the merge call failed but it is merged", async () => {
    const release = releaseMerge();
    release.mergeFails({ merged: true });

    expect(await merge(release)).toBe("merged");
    expect(release.log).toEqual([
      "--remove-label",
      "merge",
      "proof",
      "--add-label",
    ]);
  });
});

describe("judge merge when the pull request changes during the merge", () => {
  it("leaves the pending label off when the title of a release pull request changes during the merge", async () => {
    const release = releaseMerge();
    release.onMerge(() => {
      release.github.title = "chore(main): release 9.9.9";
    });

    expect(await merge(release)).toBe("refused");
    expect(release.github.merged).toBe(true);
    expect(release.github.labels).toEqual([]);
    expect(errorOf(release)).toContain(
      "PR #42 is merged, not released: rule 17: the title changed",
    );
  });

  it.each([
    ["the body changed", "rule 18", { body: "edited" }],
    ["a feat reached main", "rule 9", { featOnMain: true }],
  ])("leaves the label off after %s", async (_name, rule, change) => {
    const release = releaseMerge();
    release.onMerge(() => Object.assign(release.github, change));

    expect(await merge(release)).toBe("refused");
    expect(release.github.labels).toEqual([]);
    expect(errorOf(release)).toContain(`merged, not released: ${rule}`);
  });
});

describe("judge merge warns at each exit that leaves the label off", () => {
  it.each<[string, string, (release: Release) => void]>([
    [
      "the pull request cannot be read after a failed merge call",
      "cannot be read: HTTP 502",
      unreadableAfterTheCall,
    ],
    [
      "the second proof fails",
      "merged, not released: rule 17",
      (release) => release.onMerge(() => (release.github.title = "edited")),
    ],
    [
      "the second proof cannot run",
      "merged, not released: gh api failed",
      () =>
        vi
          .mocked(releaseContentProof)
          .mockRejectedValue(new Error("gh api failed")),
    ],
    [
      "the label cannot be put back on the merged pull request",
      "merged, not released: the proof passed",
      (release) => release.failing.add("--add-label"),
    ],
  ])("when %s", async (_name, cause, arrange) => {
    const release = releaseMerge();
    arrange(release);

    expect(await merge(release)).toBe("refused");
    expect(release.github.labels).toEqual([]);
    expect(errorOf(release)).toContain(cause);
    expect(errorOf(release)).toContain(WARNING);
    expect(errorOf(release)).toContain("`harness judge release-proof 42`");
    expect(errorOf(release)).toContain(RECORD);
    expect(errorOf(release)).not.toMatch(/update-branch|origin\/main/);
  });

  it("names both commands when the label cannot be put back on a merged pull request", async () => {
    const release = releaseMerge();
    release.failing.add("--add-label");

    await merge(release);
    const error = errorOf(release);
    expect(error.indexOf(ADD)).toBeGreaterThan(-1);
    expect(error.indexOf(DISPATCH)).toBeGreaterThan(error.indexOf(ADD));
  });
});

describe("judge merge names the command when a label write fails", () => {
  it("merges nothing when the label cannot be removed", async () => {
    const release = releaseMerge();
    release.failing.add("--remove-label");

    expect(await merge(release)).toBe("refused");
    expect(release.log).toEqual(["--remove-label"]);
    expect(errorOf(release)).toContain("PR #42 was not merged");
    expect(errorOf(release)).toContain(ADD);
  });

  it("names the add command when the label cannot be put back on the open pull request", async () => {
    const release = releaseMerge();
    release.mergeFails({ merged: false });
    release.failing.add("--add-label");

    expect(await merge(release)).toBe("refused");
    expect(errorOf(release)).toContain(ADD);
    expect(errorOf(release)).not.toContain(DISPATCH);
  });
});

describe("judge merge writes nothing for a release pull request it refuses", () => {
  it("refuses before it takes the label off when the body declares no safety pattern, and names the pull request", async () => {
    const release = releaseMerge();
    release.run.mockResolvedValueOnce({
      code: 0,
      stdout: JSON.stringify({ body: "Adds the change." }),
      stderr: "",
    });

    expect(await merge(release)).toBe("refused");
    expect(release.log).toEqual([]);
    expect(release.github.labels).toEqual([LABEL]);
    expect(errorOf(release)).toMatch(/^PR #42 was not merged: /);
  });

  it.each<[string, string, () => void]>([
    [
      "a check did not succeed on the head",
      'no "integration" check on the PR',
      () =>
        vi
          .mocked(releaseCheckGaps)
          .mockResolvedValue(['no "integration" check on the PR']),
    ],
    [
      "a release run is active",
      "a release run on main is queued (https://run/1)",
      () =>
        vi
          .mocked(activeReleaseRun)
          .mockResolvedValue({ status: "queued", url: "https://run/1" }),
    ],
    [
      "the pending label is absent",
      ADD,
      () =>
        vi
          .mocked(readReleasePull)
          .mockResolvedValue({ release: true, merged: false, labels: [] }),
    ],
  ])("refuses when %s", async (_name, cause, arrange) => {
    const release = releaseMerge();
    arrange();

    expect(await merge(release)).toBe("refused");
    expect(release.log).toEqual([]);
    expect(errorOf(release)).toContain("PR #42 was not merged");
    expect(errorOf(release)).toContain(cause);
    expect(errorOf(release)).not.toMatch(/update-branch|origin\/main/);
  });
});

describe("judge merge run again on a merged release pull request", () => {
  const rerun = async (merged: boolean, labels: string[]) => {
    const release = releaseMerge();
    vi.mocked(readReleasePull).mockResolvedValue({
      release: true,
      merged,
      labels,
    });
    const error = await refuseMerged({
      context: release.context,
      root: ROOT,
      repo: REPO,
      pr: 42,
    }).then(
      () => "",
      (refusal: Error) => refusal.message,
    );
    return { error, log: release.log };
  };

  it.each([
    ["still pending", [LABEL]],
    ["already tagged", ["autorelease: tagged"]],
  ])(
    "writes nothing and never says to add the label when it is %s",
    async (_name, labels) => {
      const { error, log } = await rerun(true, labels);

      expect(log).toEqual([]);
      expect(error).toContain("PR #42 is already merged");
      expect(error).toContain(RECORD);
      expect(error).not.toContain("was not merged");
      expect(error).not.toContain(ADD);
      expect(error).not.toContain(WARNING);
    },
  );

  it("warns, and sends the person to the recovery steps, when the label is off", async () => {
    const { error, log } = await rerun(true, []);

    expect(log).toEqual([]);
    expect(error).toContain("PR #42 is already merged");
    expect(error).toContain(WARNING);
    expect(error).toContain("`harness judge release-proof 42`");
    expect(error).toContain(RECORD);
    expect(error).not.toContain(ADD);
  });

  it("refuses nothing while the pull request is open", async () => {
    expect((await rerun(false, [])).error).toBe("");
  });
});
