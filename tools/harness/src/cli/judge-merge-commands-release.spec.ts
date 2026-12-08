import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activeReleaseRun,
  approvalFor,
  approvalText,
  readReleasePull,
  releaseCheckGaps,
  releaseContentProof,
  summary,
} from "../judge/index.js";
import { checkedPrecheck, prNumber, repoOf } from "./judge-shared.js";
import { mergeCommands } from "./judge-merge-commands.js";
import { REPO, reportOf, ROOT } from "./judge-command-support.js";
import {
  LABEL,
  RECORD,
  releaseMerge,
  releaseReport,
} from "./judge-merge-release-support.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  summary: vi.fn(),
  approvalFor: vi.fn(),
  approvalText: vi.fn(),
  trailOf: vi.fn(),
  activeReleaseRun: vi.fn(),
  readReleasePull: vi.fn(),
  releaseCheckGaps: vi.fn(),
  releaseContentProof: vi.fn(),
}));
vi.mock("./judge-owner.js", () => ({ ownerLoginFor: vi.fn() }));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  checkedPrecheck: vi.fn(),
  prNumber: vi.fn(),
  record: vi.fn(),
  repoOf: vi.fn(),
  reviewersOf: vi.fn(),
}));

const WARNING =
  "A release run that finds this label off opens a second release pull request. Do not merge it.";
const ADD = `gh pr edit 42 --add-label "${LABEL}"`;
const DISPATCH = "gh workflow run release.yaml --ref main";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(repoOf).mockResolvedValue(REPO);
  vi.mocked(checkedPrecheck).mockResolvedValue(releaseReport());
  vi.mocked(approvalFor).mockReturnValue({
    kind: "judge",
    login: "kore-judge",
    commit: "abc1234",
    at: "2026-01-02T03:00:00Z",
  });
  vi.mocked(approvalText).mockReturnValue("the judge approval");
  vi.mocked(summary).mockReturnValue("SUMMARY");
});

type Release = ReturnType<typeof releaseMerge>;

const merge = (release: Release) => mergeCommands.merge?.run(release.context);
const errorOf = (release: Release): string =>
  String(release.stderr.mock.calls[0]?.[0]);

function unreadableAfterTheCall(release: Release): void {
  release.mergeFails({ merged: false });
  vi.mocked(readReleasePull)
    .mockResolvedValueOnce({ release: true, merged: false, labels: [LABEL] })
    .mockRejectedValue(new Error("HTTP 502"));
}

describe("judge merge holds the pending label across a release merge", () => {
  it("takes the label off, merges the pinned head, proves the merged pull request, then puts the label back", async () => {
    const release = releaseMerge();

    expect(await merge(release)).toBe(0);
    expect(release.log).toEqual([
      "--remove-label",
      "merge",
      "proof",
      "--add-label",
    ]);
    expect(release.run.mock.calls.map(([, args]) => args)).toEqual([
      ["pr", "edit", "42", "--repo", REPO, "--remove-label", LABEL],
      [
        "pr",
        "merge",
        "42",
        "--repo",
        REPO,
        "--squash",
        "--match-head-commit",
        "abc1234",
      ],
      ["pr", "edit", "42", "--repo", REPO, "--add-label", LABEL],
    ]);
    expect(release.stdout).toHaveBeenCalledWith(
      "PR #42: squash-merged at abc1234 on the judge approval\n",
    );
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

    expect(await merge(release)).toBe(1);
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

    expect(await merge(release)).toBe(0);
    expect(release.log).toEqual([
      "--remove-label",
      "merge",
      "proof",
      "--add-label",
    ]);
  });

  it.each([
    ["the body changed", "rule 18", { body: "edited" }],
    ["a feat reached main", "rule 9", { featOnMain: true }],
  ])("leaves the label off after %s", async (_name, rule, change) => {
    const release = releaseMerge();
    release.onMerge(() => Object.assign(release.github, change));

    expect(await merge(release)).toBe(1);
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

    expect(await merge(release)).toBe(1);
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

    expect(await merge(release)).toBe(1);
    expect(release.log).toEqual(["--remove-label"]);
    expect(errorOf(release)).toContain("PR #42 was not merged");
    expect(errorOf(release)).toContain(ADD);
  });

  it("names the add command when the label cannot be put back on the open pull request", async () => {
    const release = releaseMerge();
    release.mergeFails({ merged: false });
    release.failing.add("--add-label");

    expect(await merge(release)).toBe(1);
    expect(errorOf(release)).toContain(ADD);
    expect(errorOf(release)).not.toContain(DISPATCH);
  });
});

describe("judge merge writes nothing for a release pull request it refuses", () => {
  it("refuses when the proof fails, from the precheck", async () => {
    const release = releaseMerge();
    vi.mocked(checkedPrecheck).mockResolvedValue(
      reportOf({ ok: false, releaseProof: { result: "fail" } }),
    );

    expect(await merge(release)).toBe(1);
    expect(release.log).toEqual([]);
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

    expect(await merge(release)).toBe(1);
    expect(release.log).toEqual([]);
    expect(errorOf(release)).toContain("PR #42 was not merged");
    expect(errorOf(release)).toContain(cause);
    expect(errorOf(release)).not.toMatch(/update-branch|origin\/main/);
  });
});

describe("judge merge of a pull request with no release proof", () => {
  it("merges as before: one squash merge, no label write and no release read", async () => {
    const release = releaseMerge();
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());

    expect(await merge(release)).toBe(0);
    expect(release.log).toEqual(["merge"]);
    expect(releaseCheckGaps).not.toHaveBeenCalled();
    expect(readReleasePull).not.toHaveBeenCalled();
    expect(releaseContentProof).not.toHaveBeenCalled();
  });
});
