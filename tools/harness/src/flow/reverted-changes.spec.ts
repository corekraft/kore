import { describe, expect, it } from "vitest";
import {
  type MainCommit,
  type MergedPull,
  revertedChanges,
} from "./reverted-changes.js";

/** A merged pull request; its merge commit is the squash commit that landed it on main. */
function pull(
  number: number,
  mergedAt: string,
  mergeCommit: string | undefined = String(number).padStart(40, "0"),
): MergedPull {
  return mergeCommit === undefined
    ? { number, mergedAt }
    : { number, mergedAt, mergeCommit };
}

/** A commit on main with its full message, subject first. */
function commit(sha: string, at: string, message: string): MainCommit {
  return { sha, at, message };
}

/** A revert commit as GitHub's revert button and `git revert` write it. */
function revertOf(
  sha: string,
  at: string,
  title: string,
  target: string,
): MainCommit {
  return commit(
    `r${sha}`,
    at,
    `Revert "${title}"\n\nThis reverts commit ${target}.`,
  );
}

const MERGED = "2026-11-02T10:00:00Z"; // a Monday
const LATER = "2026-12-20T10:00:00Z";

describe("revertedChanges: a merged revert marks its pull request (plan 18, measure)", () => {
  it("marks a pull request reverted by a revert commit that names its merge commit", () => {
    const merge = pull(12, MERGED);
    const changes = revertedChanges(
      [merge],
      [revertOf("x", LATER, "feat: thing (#12)", merge.mergeCommit ?? "")],
    );
    expect(changes).toEqual([
      { number: 12, week: "2026-11-02", revertedBy: "rx" },
    ]);
  });

  it("marks it however late the revert lands", () => {
    const merge = pull(12, MERGED);
    const changes = revertedChanges(
      [merge],
      [
        revertOf(
          "x",
          "2030-01-01T00:00:00Z",
          "feat: thing (#12)",
          merge.mergeCommit ?? "",
        ),
      ],
    );
    expect(changes.map((change) => change.number)).toEqual([12]);
  });

  it("matches a revert that names the merge commit by a short prefix", () => {
    const merge = pull(12, MERGED, "abc1234" + "f".repeat(33));
    const changes = revertedChanges(
      [merge],
      [
        commit(
          "r1",
          LATER,
          'Revert "feat: thing (#12)"\n\nThis reverts commit abc1234.',
        ),
      ],
    );
    expect(changes.map((change) => change.number)).toEqual([12]);
  });

  it("marks it from the subject alone when the revert quotes the pull request's title", () => {
    const changes = revertedChanges(
      [pull(12, MERGED)],
      [commit("r1", LATER, 'Revert "feat: thing (#12)"')],
    );
    expect(changes.map((change) => change.number)).toEqual([12]);
  });

  it("marks it from a squash-merged revert whose subject ends with the revert pull request's number", () => {
    const changes = revertedChanges(
      [pull(12, MERGED)],
      [commit("r1", LATER, 'Revert "feat: thing (#12)" (#20)')],
    );
    expect(changes.map((change) => change.number)).toEqual([12]);
  });
});

describe("revertedChanges: a pull request is listed once (plan 18, measure)", () => {
  it("lists a pull request reverted more than once a single time, by its earliest revert", () => {
    const merge = pull(12, MERGED);
    const changes = revertedChanges(
      [merge],
      [
        revertOf(
          "first",
          "2026-11-10T10:00:00Z",
          "feat: thing (#12)",
          merge.mergeCommit ?? "",
        ),
        revertOf(
          "second",
          "2026-11-11T10:00:00Z",
          "feat: thing (#12)",
          merge.mergeCommit ?? "",
        ),
      ],
    );
    expect(changes).toEqual([
      { number: 12, week: "2026-11-02", revertedBy: "rfirst" },
    ]);
  });
});

describe("revertedChanges: the week of the original merge (plan 18, measure)", () => {
  it("counts the revert against the week the pull request merged in, not the week of the revert", () => {
    const merge = pull(12, "2026-11-04T23:30:00Z"); // a Wednesday
    const changes = revertedChanges(
      [merge],
      [revertOf("x", LATER, "feat: thing (#12)", merge.mergeCommit ?? "")],
    );
    expect(changes).toEqual([
      { number: 12, week: "2026-11-02", revertedBy: "rx" },
    ]);
  });

  it("starts the week on the Monday in UTC, so a Sunday merge belongs to the week before", () => {
    const merge = pull(12, "2026-11-08T23:59:59Z"); // a Sunday
    const changes = revertedChanges(
      [merge],
      [revertOf("x", LATER, "feat: thing (#12)", merge.mergeCommit ?? "")],
    );
    expect(changes.map((change) => change.week)).toEqual(["2026-11-02"]);
  });

  it("puts a merge at the first instant of a Monday in the week that Monday starts", () => {
    const merge = pull(12, "2026-11-09T00:00:00Z"); // a Monday
    const changes = revertedChanges(
      [merge],
      [revertOf("x", LATER, "feat: thing (#12)", merge.mergeCommit ?? "")],
    );
    expect(changes.map((change) => change.week)).toEqual(["2026-11-09"]);
  });
});

describe("revertedChanges: what does not count (plan 18, measure)", () => {
  it("does not mark a pull request reverted by a commit that only mentions it", () => {
    const changes = revertedChanges(
      [pull(12, MERGED)],
      [
        commit(
          "m1",
          LATER,
          "docs: explain the change from #12\n\nSee #12 and Refs #12.",
        ),
      ],
    );
    expect(changes).toEqual([]);
  });

  it("does not mark a pull request reverted by a commit titled Revert that is not a revert", () => {
    const changes = revertedChanges(
      [pull(12, MERGED)],
      [commit("m1", LATER, "Revert the probe timeout to 30s (#12)")],
    );
    expect(changes).toEqual([]);
  });

  it("does not mark a pull request reverted by a revert of another pull request's merge", () => {
    const changes = revertedChanges(
      [pull(12, MERGED, "1".repeat(40))],
      [revertOf("x", LATER, "feat: other (#13)", "2".repeat(40))],
    );
    expect(changes).toEqual([]);
  });

  it("does not mark a pull request reverted by a revert that lands before its merge", () => {
    const merge = pull(12, MERGED);
    const changes = revertedChanges(
      [merge],
      [
        revertOf(
          "x",
          "2026-10-30T10:00:00Z",
          "feat: thing (#12)",
          merge.mergeCommit ?? "",
        ),
      ],
    );
    expect(changes).toEqual([]);
  });

  it("does not mark a pull request reverted by a revert of a revert, which re-applies it", () => {
    const changes = revertedChanges(
      [pull(12, MERGED)],
      [commit("r1", LATER, 'Revert "Revert "feat: thing (#12)""')],
    );
    expect(changes).toEqual([]);
  });

  it("returns nothing when no commit reverts anything", () => {
    expect(revertedChanges([pull(12, MERGED)], [])).toEqual([]);
  });
});

describe("revertedChanges: ordering and no merge commit (plan 18, measure)", () => {
  it("marks a pull request with no merge commit recorded from its revert's subject", () => {
    const changes = revertedChanges(
      [pull(12, MERGED, undefined)],
      [commit("r1", LATER, 'Revert "feat: thing (#12)"')],
    );
    expect(changes.map((change) => change.number)).toEqual([12]);
  });

  it("lists the reverted pull requests earliest merge first", () => {
    const changes = revertedChanges(
      [pull(13, "2026-11-10T10:00:00Z"), pull(12, MERGED)],
      [
        commit("r13", LATER, 'Revert "feat: second (#13)"'),
        commit("r12", LATER, 'Revert "feat: first (#12)"'),
      ],
    );
    expect(changes.map((change) => change.number)).toEqual([12, 13]);
  });
});
