import { describe, expect, it } from "vitest";
import { run } from "../../src/cli/index.js";
import {
  HEAD_SHA,
  LEDGER,
  REVIEWER,
  namesRepo,
  scenario,
  type Harness,
} from "./judge-support.js";

const UNDERCURRENT = "corekraft/undercurrent";
const FULL_YML_ABSENT = {
  match: (c: string, a: readonly string[]) =>
    c === "gh" &&
    a[0] === "api" &&
    a.some((x) => x.endsWith("/.github/workflows/full.yml")),
  result: { code: 1, stderr: "gh: Not Found (HTTP 404)" },
};
const BEHIND_MAIN = {
  match: (c: string, a: readonly string[]) =>
    c === "gh" && a[1] === "view" && a.includes("mergeStateStatus"),
  result: { stdout: '{"mergeStateStatus":"BEHIND"}\n' },
};
const MERGE_REFUSED = {
  match: (c: string, a: readonly string[]) => c === "gh" && a[1] === "merge",
  result: { code: 1, stderr: "head branch is out of date" },
};

const merge = (h: Harness) =>
  run(
    [
      "judge",
      "merge",
      "42",
      "--json",
      "--reviewer",
      REVIEWER,
      "--repo",
      UNDERCURRENT,
    ],
    h.deps,
  );

const ghCalls = (h: Harness) =>
  h.runner.calls.filter((c) => c.command === "gh").map((c) => c.args.join(" "));
const merges = (h: Harness) =>
  ghCalls(h).filter((c) => c.startsWith("pr merge"));
const SQUASH_BODY = /--body (.*) --match-head-commit/s;
const withBodyPlaceholder = (call: string): string =>
  call.replace(SQUASH_BODY, "--body <body> --match-head-commit");
const trailerOf = (call: string): string => SQUASH_BODY.exec(call)?.[1] ?? "";

describe("judge merge --repo gates a named repository on its full run", () => {
  it("refuses a head with no full run, merges nothing, and writes no ledger event", async () => {
    const h = scenario({ runs: [] });
    expect(await merge(h)).toBe(1);
    expect(merges(h)).toEqual([]);
    expect(h.err()).toContain("not merged");
    expect(JSON.parse(h.out())).toMatchObject({ merged: false });
    expect(h.files.get(LEDGER)).toBeUndefined();
  });

  it("squash-merges a head whose full run is green, with --repo on the merge call", async () => {
    const h = scenario();
    expect(await merge(h)).toBe(0);
    expect(merges(h).map(withBodyPlaceholder)).toEqual([
      `pr merge 42 --repo ${UNDERCURRENT} --squash --body <body> --match-head-commit ${HEAD_SHA}`,
    ]);
    expect(trailerOf(merges(h)[0] ?? "")).toMatch(
      /\n\nSafety-pattern: no-behaviour-change$/,
    );
    expect(JSON.parse(h.out())).toMatchObject({ pr: 42, merged: true });
  });

  it("refuses a head whose full run failed, and merges nothing", async () => {
    const h = scenario({ fullJobs: [{ name: "full", conclusion: "failure" }] });
    expect(await merge(h)).toBe(1);
    expect(merges(h)).toEqual([]);
    expect(JSON.parse(h.out())).toMatchObject({ merged: false });
  });

  it("merges when full.yml is absent from the default branch and check is green, and lists the full run as unverified", async () => {
    const h = scenario({ first: [FULL_YML_ABSENT] });
    expect(await merge(h)).toBe(0);
    expect(merges(h)).toHaveLength(1);
    expect(JSON.parse(h.out())).toMatchObject({
      merged: true,
      unverified: expect.arrayContaining([
        expect.stringContaining("full.yml not on the default branch"),
      ]),
    });
  });

  it("names the update-branch fix when the named repository's PR is behind main", async () => {
    const h = scenario({ first: [MERGE_REFUSED, BEHIND_MAIN] });
    expect(await merge(h)).toBe(1);
    expect(h.err()).toContain("its branch is behind main");
    expect(h.err()).toContain(
      `run \`gh pr update-branch 42 --repo ${UNDERCURRENT}\`; then rerun \`harness judge merge 42 --repo ${UNDERCURRENT}\``,
    );
    expect(ghCalls(h)).toContain(
      `pr view 42 --repo ${UNDERCURRENT} --json mergeStateStatus`,
    );
  });

  it("names the named repository in the rerun hint when gh refuses the merge", async () => {
    const h = scenario({ first: [MERGE_REFUSED] });
    expect(await merge(h)).toBe(1);
    expect(h.err()).toContain(
      `rerun \`harness judge merge 42 --repo ${UNDERCURRENT}\``,
    );
  });

  it("names the named repository on every gh call, and never the origin repository", async () => {
    const h = scenario();
    await merge(h);
    const calls = h.runner.calls.filter((c) => c.command === "gh");
    expect(calls.length).toBeGreaterThan(3);
    for (const call of calls) {
      expect(namesRepo(call.args, UNDERCURRENT)).toBe(true);
    }
  });
});

describe("judge merge --repo names the named repository when its precheck refuses", () => {
  it("says to fix what it reports in that repository and rerun with --repo, never with send-back", async () => {
    const h = scenario({ body: "no pattern here" });
    expect(await merge(h)).toBe(1);
    expect(merges(h)).toEqual([]);
    expect(h.err()).toContain(
      `Fix what it reports in ${UNDERCURRENT}, then rerun \`harness judge merge 42 --repo ${UNDERCURRENT}\`.`,
    );
    expect(h.err()).not.toContain("send-back");
  });
});
