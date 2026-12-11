import { beforeEach, describe, expect, it, vi } from "vitest";
import { outcomeSection } from "../idea/index.js";
import { JudgeError } from "../judge/index.js";
import { expandProofRefusals } from "./judge-expand-proof-facts.js";

vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../idea/index.js")>()),
  outcomeSection: vi.fn(),
}));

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
const ADDED = JSON.stringify(["added", "tools/harness/src/cli/new.ts", ""]);
const CATALOG = JSON.stringify([
  "modified",
  "infra/catalog/flags.yaml",
  '+      "name": "new-flag",\n',
]);
const IDEA = [
  "# Idea",
  "",
  "## Outcome",
  "",
  "- Kind: verification",
  "- Result: confirmed",
  "- Environment: local",
  "- Flag: new-flag",
].join("\n");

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
    ["pulls/42/files", `${ADDED}\n${CATALOG}\n`],
    [
      "contents/tools/harness/src/cli/new.ts?ref=main",
      "tools/harness/src/cli/new.ts\n",
    ],
    ["contents/docs/ideas?ref=main", "docs/ideas/0007-new.md\n"],
    ["contents/docs/ideas/0007-new.md?ref=main", IDEA],
  ];
}

beforeEach(() => {
  vi.mocked(outcomeSection).mockImplementation((text) => text);
});

describe("expandProofRefusals reads the merge and the check run", () => {
  it("passes when the expand PR is merged, its check passed and its new files and flags hold on main", async () => {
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
    const failed = JSON.stringify({
      check_runs: [
        {
          name: "check",
          conclusion: "failure",
          app: { slug: "github-actions" },
        },
      ],
    });
    const refusals = await expandProofRefusals(
      apiOf(mergedRoutes([["commits/abc123/check-runs", failed]])),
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
});

describe("expandProofRefusals reads the added files and the flags", () => {
  it("refuses an added file that is not on main, and names it", async () => {
    const refusals = await expandProofRefusals(
      apiOf(
        mergedRoutes([
          ["contents/tools/harness/src/cli/new.ts?ref=main", new Error("404")],
        ]),
      ),
      REPO,
      42,
    );
    expect(refusals.join("\n")).toContain(
      "tools/harness/src/cli/new.ts, added by expand PR #42, is not on main",
    );
  });

  it("refuses a new flag with no confirmed local verification outcome recorded on main", async () => {
    const production = IDEA.replace(
      "Environment: local",
      "Environment: production",
    );
    const refusals = await expandProofRefusals(
      apiOf(
        mergedRoutes([
          ["contents/docs/ideas/0007-new.md?ref=main", production],
        ]),
      ),
      REPO,
      42,
    );
    expect(refusals.join("\n")).toContain(
      "new-flag, added to the flag catalog by expand PR #42, has no confirmed local verification outcome recorded on main",
    );
  });

  it("does not read the idea records when the PR adds no flag", async () => {
    const api = apiOf(mergedRoutes([["pulls/42/files", `${ADDED}\n`]]));
    expect(await expandProofRefusals(api, REPO, 42)).toEqual([]);
    expect(
      api.mock.calls.some(([args]) => args.join(" ").includes("docs/ideas")),
    ).toBe(false);
  });

  it("refuses a catalog change that GitHub returns with no diff, since its new flags cannot be read", async () => {
    const noPatch = JSON.stringify([
      "modified",
      "infra/catalog/flags.yaml",
      "",
    ]);
    const refusals = await expandProofRefusals(
      apiOf(mergedRoutes([["pulls/42/files", `${noPatch}\n`]])),
      REPO,
      42,
    );
    expect(refusals.join("\n")).toContain(
      "GitHub gave no diff for infra/catalog/flags.yaml in expand PR #42",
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
