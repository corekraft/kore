import { describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import { expandProofRefusals } from "./judge-expand-proof-facts.js";

const REPO = "corekraft/kore";
const MERGED = JSON.stringify({
  state: "MERGED",
  baseRefName: "main",
  mergeCommit: { oid: "abc123" },
});
const PASSED = JSON.stringify({
  check_runs: [
    { name: "check", conclusion: "success", app: { slug: "github-actions" } },
  ],
});
const FAILED = JSON.stringify({
  check_runs: [
    { name: "check", conclusion: "failure", app: { slug: "github-actions" } },
  ],
});
const ADDED = JSON.stringify(["added", "tools/harness/src/cli/new.ts"]);

type Route = [match: string, answer: string | Error];

function apiOf(routes: Route[]) {
  return vi.fn(async (args: readonly string[]) => {
    const key = args.join(" ");
    const hit = routes.find(([match]) => key.includes(match));
    if (hit === undefined) {
      throw new Error(`unexpected gh call: ${key}`);
    }
    if (hit[1] instanceof Error) {
      throw hit[1];
    }
    return hit[1];
  });
}

function mergedRoutes(overrides: Route[] = []): Route[] {
  return [
    ...overrides,
    ["pr view 42", MERGED],
    ["commits/abc123/check-runs", PASSED],
    ["pulls/42/files", `${ADDED}\n`],
    [
      "contents/tools/harness/src/cli/new.ts?ref=main",
      "tools/harness/src/cli/new.ts\n",
    ],
  ];
}

describe("expandProofRefusals reads the merge and the check run", () => {
  it("passes when the expand PR is merged, its check passed and its added files are on main", async () => {
    expect(await expandProofRefusals(apiOf(mergedRoutes()), REPO, 42)).toEqual(
      [],
    );
  });

  it("refuses an expand PR that is not merged into main", async () => {
    const api = apiOf(
      mergedRoutes([
        ["pr view 42", JSON.stringify({ state: "OPEN", baseRefName: "main" })],
      ]),
    );
    const refusals = await expandProofRefusals(api, REPO, 42);
    expect(refusals.join("\n")).toContain(
      "expand PR #42 is not merged into main",
    );
  });

  it("refuses when the check run on the merge commit did not succeed", async () => {
    const refusals = await expandProofRefusals(
      apiOf(mergedRoutes([["commits/abc123/check-runs", FAILED]])),
      REPO,
      42,
    );
    expect(refusals.join("\n")).toContain(
      "the check run named check on merge commit abc123 of expand PR #42 did not succeed",
    );
  });

  it("refuses when no check run named check from github-actions ran on the merge commit", async () => {
    const other = JSON.stringify({
      check_runs: [
        { name: "check", conclusion: "success", app: { slug: "someone-else" } },
      ],
    });
    const refusals = await expandProofRefusals(
      apiOf(mergedRoutes([["commits/abc123/check-runs", other]])),
      REPO,
      42,
    );
    expect(refusals.join("\n")).toContain(
      "no check run named check from github-actions ran on merge commit abc123",
    );
  });
  it("asks to wait, not to fix, when the check run has not finished", async () => {
    const queued = JSON.stringify({
      check_runs: [
        { name: "check", conclusion: null, app: { slug: "github-actions" } },
      ],
    });
    const refusals = await expandProofRefusals(
      apiOf(mergedRoutes([["commits/abc123/check-runs", queued]])),
      REPO,
      42,
    );
    expect(refusals.join("\n")).toContain(
      "the check run named check on merge commit abc123 of expand PR #42 has not finished; wait for it to finish",
    );
    expect(refusals.join("\n")).not.toContain("did not succeed");
  });
});

describe("expandProofRefusals words each refusal for the writer", () => {
  it("names the merge commit and says to rerun the failed check on it, not to fix main", async () => {
    const refusals = await expandProofRefusals(
      apiOf(mergedRoutes([["commits/abc123/check-runs", FAILED]])),
      REPO,
      42,
    );
    expect(refusals.join("\n")).toContain(
      "rerun the failed check on merge commit abc123, and the proof stays refused if it fails again",
    );
    expect(refusals.join("\n")).not.toContain("fix it on main");
  });

  it("names no harness command in any refusal, because none exists at this commit", async () => {
    const refusals = await expandProofRefusals(
      apiOf(
        mergedRoutes([
          ["commits/abc123/check-runs", FAILED],
          [
            "contents/tools/harness/src/cli/new.ts?ref=main",
            new Error("HTTP 404: Not Found"),
          ],
        ]),
      ),
      REPO,
      42,
    );
    expect(refusals).toHaveLength(2);
    expect(refusals.join("\n")).not.toContain("harness judge");
  });

  it("says to wait when the push run on the merge commit is still going, and that the proof stays refused when none ran", async () => {
    const refusals = await expandProofRefusals(
      apiOf(
        mergedRoutes([
          ["commits/abc123/check-runs", JSON.stringify({ check_runs: [] })],
        ]),
      ),
      REPO,
      42,
    );
    expect(refusals.join("\n")).toContain(
      "If the check workflow's push run on merge commit abc123 is still running, wait for it to finish, then check expand PR #42 again.",
    );
    expect(refusals.join("\n")).toContain(
      "If no such push run exists, the proof stays refused.",
    );
  });
});

describe("expandProofRefusals reads the added files on main", () => {
  it("refuses an added file that is not on main, and names it", async () => {
    const refusals = await expandProofRefusals(
      apiOf(
        mergedRoutes([
          [
            "contents/tools/harness/src/cli/new.ts?ref=main",
            new Error("HTTP 404: Not Found"),
          ],
        ]),
      ),
      REPO,
      42,
    );
    expect(refusals.join("\n")).toContain(
      "tools/harness/src/cli/new.ts, added by expand PR #42, is not on main",
    );
  });

  it("does not look up a file the PR modified or removed, so its absence from main is no refusal", async () => {
    const modified = JSON.stringify([
      "modified",
      "tools/harness/src/cli/old.ts",
    ]);
    const api = apiOf(mergedRoutes([["pulls/42/files", `${modified}\n`]]));
    expect(await expandProofRefusals(api, REPO, 42)).toEqual([]);
    expect(
      api.mock.calls.some(([args]) => args.join(" ").includes("old.ts")),
    ).toBe(false);
  });

  it("looks up an added file whose name has a space with the space encoded", async () => {
    const spaced = JSON.stringify(["added", "tools/harness/my new.ts"]);
    const api = apiOf(
      mergedRoutes([
        ["pulls/42/files", `${spaced}\n`],
        [
          "contents/tools/harness/my%20new.ts?ref=main",
          "tools/harness/my new.ts\n",
        ],
      ]),
    );
    expect(await expandProofRefusals(api, REPO, 42)).toEqual([]);
    expect(
      api.mock.calls.some(([args]) =>
        args.join(" ").includes("contents/tools/harness/my%20new.ts?ref=main"),
      ),
    ).toBe(true);
  });

  it("refuses a spaced file that is not on main and names it as written", async () => {
    const spaced = JSON.stringify(["added", "tools/harness/my new.ts"]);
    const refusals = await expandProofRefusals(
      apiOf(
        mergedRoutes([
          ["pulls/42/files", `${spaced}\n`],
          [
            "contents/tools/harness/my%20new.ts?ref=main",
            new Error("HTTP 404: Not Found"),
          ],
        ]),
      ),
      REPO,
      42,
    );
    expect(refusals.join("\n")).toContain(
      "tools/harness/my new.ts, added by expand PR #42, is not on main",
    );
  });
});

describe("expandProofRefusals reads GitHub's answers", () => {
  it("throws, rather than refusing the file, when GitHub fails for a reason other than a missing file", async () => {
    const api = apiOf(
      mergedRoutes([
        [
          "contents/tools/harness/src/cli/new.ts?ref=main",
          new Error("HTTP 500: server error"),
        ],
      ]),
    );
    await expect(expandProofRefusals(api, REPO, 42)).rejects.toThrow(
      "HTTP 500: server error",
    );
  });

  it("throws a JudgeError naming the check runs when an element of their list is not an object", async () => {
    const api = apiOf(
      mergedRoutes([
        ["commits/abc123/check-runs", JSON.stringify({ check_runs: [null] })],
      ]),
    );
    await expect(expandProofRefusals(api, REPO, 42)).rejects.toThrow(
      JudgeError,
    );
    await expect(expandProofRefusals(api, REPO, 42)).rejects.toThrow(
      "gh returned unreadable output for the check runs of expand PR #42",
    );
  });

  it("throws a JudgeError naming the PR when GitHub's answer for the PR is not JSON", async () => {
    const api = apiOf(mergedRoutes([["pr view 42", "not json"]]));
    await expect(expandProofRefusals(api, REPO, 42)).rejects.toThrow(
      JudgeError,
    );
    await expect(expandProofRefusals(api, REPO, 42)).rejects.toThrow(
      "gh returned unreadable output for the PR of expand PR #42",
    );
  });
});
