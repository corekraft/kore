import { describe, expect, it } from "vitest";
import { run } from "../../src/cli/index.js";
import { testHarness } from "../../src/testing/index.js";
import { BUNDLE, INVENTORY, inventoryWith } from "./judge-support.js";
import type { FakeResponse } from "../../src/testing/index.js";

const URL = "https://github.com/corekraft/kore/actions/runs/9/job/1";
const job = (name: string) => ({
  name,
  status: "COMPLETED",
  conclusion: "SUCCESS",
  detailsUrl: URL,
});

const HEAD = "abc1234def5678abc1234def5678abc1234def56";

const runList = (stdout: string): FakeResponse => ({
  match: (c, a) => c === "gh" && a[0] === "run" && a[1] === "list",
  result: { stdout },
});

interface GivenComment {
  body: string;
  author: { login: string };
  createdAt: string;
}

function restComments(overrides: Record<string, unknown>) {
  const given = (overrides["comments"] ?? []) as GivenComment[];
  return given.map((c) => ({
    body: c.body,
    user: { login: c.author.login, type: "User" },
    performed_via_github_app: null,
    created_at: c.createdAt,
  }));
}

function pr(
  overrides: Record<string, unknown>,
  runView?: FakeResponse,
  list?: FakeResponse,
) {
  const view = {
    body: "Safety pattern: expand-contract",
    headRefOid: HEAD,
    statusCheckRollup: [job("check"), job("scan")],
    commits: [{ committedDate: "2026-01-01T00:00:00Z" }],
    comments: [],
    ...overrides,
  };
  const h = testHarness({
    env: {},
    files: { [INVENTORY]: inventoryWith() },
    responses: [
      {
        match: (c, a) => c === "git" && a.includes("--git-common-dir"),
        result: { stdout: "/repo/.git\n" },
      },
      {
        match: (c, a) => c === "git" && a[0] === "remote",
        result: { stdout: "https://github.com/corekraft/kore.git\n" },
      },
      {
        match: (c, a) => c === "gh" && a[1] === "view" && a[0] === "pr",
        result: { stdout: JSON.stringify(view) },
      },
      {
        match: (c, a) => c === "gh" && a[1] === "diff",
        result: { stdout: "" },
      },
      {
        match: (c, a) =>
          c === "gh" &&
          a[0] === "api" &&
          a.some((x) => x.endsWith("/comments")),
        result: { stdout: JSON.stringify([restComments(overrides)]) },
      },
      ...(list === undefined
        ? [
            runList(
              JSON.stringify([{ databaseId: 9, headSha: HEAD, url: URL }]),
            ),
          ]
        : [list]),
      ...(runView === undefined ? [] : [runView]),
    ],
  });
  h.deps.bundleUrl = BUNDLE;
  return h;
}

const view = (result: FakeResponse["result"]): FakeResponse => ({
  match: (c, a) => c === "gh" && a[0] === "run" && a[1] === "view",
  result,
});

describe("judge precheck edge cases", () => {
  it("reports coverage missing when gh run view fails", async () => {
    const h = pr({}, view({ code: 1, stderr: "boom" }));
    expect(await run(["judge", "precheck", "7", "--json"], h.deps)).toBe(1);
    expect(JSON.parse(h.out()).checks.coverage).toMatchObject({
      result: "missing",
    });
  });

  it("reports coverage missing when gh run view prints garbage", async () => {
    const h = pr({}, view({ stdout: "garbage" }));
    await run(["judge", "precheck", "7", "--json"], h.deps);
    expect(JSON.parse(h.out()).checks.coverage.detail).toContain("unreadable");
  });

  it("reports coverage pending while the full job has no conclusion", async () => {
    const h = pr(
      {},
      view({
        stdout: JSON.stringify({
          status: "in_progress",
          jobs: [{ name: "full", conclusion: "" }],
        }),
      }),
    );
    await run(["judge", "precheck", "7", "--json"], h.deps);
    expect(JSON.parse(h.out()).checks.coverage.result).toBe("pending");
  });

  it("reports coverage missing when no full run was dispatched for the head", async () => {
    const h = pr({}, undefined, runList("[]"));
    await run(["judge", "precheck", "7", "--json"], h.deps);
    expect(JSON.parse(h.out()).checks.coverage).toMatchObject({
      result: "missing",
      detail: expect.stringContaining("harness queue merge"),
    });
  });

  it("does not trust any review when the PR lists no commit to compare against", async () => {
    const h = pr({
      commits: [],
      comments: [
        {
          body: "principles-review: No violations.",
          author: { login: "bot" },
          createdAt: "2026-01-02T00:00:00Z",
        },
      ],
    });
    await run(
      ["judge", "precheck", "7", "--json", "--reviewer", "bot"],
      h.deps,
    );
    expect(JSON.parse(h.out()).checks.principlesReview.result).toBe(
      "unverified",
    );
  });
});

describe("judge precheck readable output and errors", () => {
  it("prints the mismatch, details and unverified items in the readable summary", async () => {
    const h = pr({ body: "Safety pattern: feature-flagged" });
    expect(await run(["judge", "precheck", "7"], h.deps)).toBe(1);
    expect(h.out()).toContain("pattern mismatch:");
    expect(h.out()).toContain("unverified: gating not verified");
    expect(h.out()).toContain("principlesReview: missing (");
  });

  it("prints the readable reason for a missing declaration", async () => {
    const h = pr({ body: "nothing" });
    expect(await run(["judge", "precheck", "7"], h.deps)).toBe(1);
    expect(h.out()).toContain("Safety pattern:");
  });

  it("reports unreadable gh output as a JSON error under --json", async () => {
    const h = testHarness({
      env: { KORE_ROOT: "/repo" },
      files: { [INVENTORY]: inventoryWith() },
      responses: [
        {
          match: (c, a) => c === "git" && a.includes("--git-common-dir"),
          result: { stdout: "/repo/.git\n" },
        },
        {
          match: (c, a) => c === "git" && a[0] === "remote",
          result: { stdout: "https://github.com/corekraft/kore.git\n" },
        },
        { match: () => true, result: { stdout: "garbage" } },
      ],
    });
    h.deps.bundleUrl = BUNDLE;
    expect(await run(["judge", "precheck", "7", "--json"], h.deps)).toBe(1);
    const lines = h.err().split("\n");
    expect(lines[0]).toMatch(/^warning: /);
    const json = lines.find((line) => line.startsWith("{")) ?? "";
    expect(JSON.parse(json).error).toContain("unreadable");
  });
});
