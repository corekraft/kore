import { describe, expect, it, vi } from "vitest";
import { readExpandStep } from "./expand-step.js";
import type { Api } from "./manifest-source.js";

const OWNER = "junners";
const REPO = "junners/corekraft";
const PROOF = "Expand proof: #547 ok";
const MERGED_JSON = JSON.stringify({ mergedAt: "2026-11-14T15:19:20Z" });
const REST_ARGS = [
  "api",
  "repos/junners/corekraft/issues/502/comments",
  "--paginate",
  "--slurp",
];
const ISSUE_ARGS = ["issue", "view", "502", "--json", "comments"];
const FACTS = {
  pr: 584,
  expandPr: 547,
  idea: "502",
  headCommittedAt: "2026-11-14T16:00:00Z",
  reviewers: [OWNER],
  repo: REPO,
};

function userRow(type: string): string {
  return JSON.stringify([
    [
      {
        body: PROOF,
        user: { login: OWNER, type },
        created_at: "2026-11-14T17:00:00Z",
      },
    ],
  ]);
}

const ISSUE_JSON = JSON.stringify({
  comments: [
    {
      body: PROOF,
      author: { login: OWNER },
      createdAt: "2026-11-14T17:00:00Z",
    },
  ],
});

function apiWith(rest: string): Api {
  return vi.fn<Api>(async (args) => {
    if (args[0] === "pr") {
      return MERGED_JSON;
    }
    return args[0] === "api" ? rest : ISSUE_JSON;
  });
}

describe("readExpandStep reads the idea's comments with account types while trust is on", () => {
  it("reads the idea's comments from REST, with their account types", async () => {
    const api = apiWith(userRow("User"));
    await readExpandStep(api, { ...FACTS, trust: { owner: OWNER } }, api);
    expect(api).toHaveBeenCalledWith(REST_ARGS);
    expect(api).not.toHaveBeenCalledWith(ISSUE_ARGS);
  });

  it("counts an expand proof from the owner's user account", async () => {
    const api = apiWith(userRow("User"));
    await expect(
      readExpandStep(api, { ...FACTS, trust: { owner: OWNER } }, api),
    ).resolves.toEqual({ result: "pass" });
  });

  it("refuses an expand proof from a bot account named as the owner", async () => {
    const api = apiWith(userRow("Bot"));
    await expect(
      readExpandStep(api, { ...FACTS, trust: { owner: OWNER } }, api),
    ).resolves.toMatchObject({
      result: "missing",
      detail: expect.stringContaining('no "Expand proof: #547" comment'),
    });
  });

  it("is missing, naming the issue, when the REST comments cannot be read", async () => {
    const api = apiWith("not json");
    await expect(
      readExpandStep(api, { ...FACTS, trust: { owner: OWNER } }, api),
    ).resolves.toEqual({
      result: "missing",
      detail: "gh returned unreadable comments for issue #502",
    });
  });
});

describe("readExpandStep keeps the issue view read while trust is off", () => {
  it("reads the issue view and counts every comment, as before", async () => {
    const api = apiWith(userRow("Bot"));
    await expect(
      readExpandStep(api, { ...FACTS, trust: undefined }, api),
    ).resolves.toEqual({ result: "pass" });
    expect(api).toHaveBeenCalledWith(ISSUE_ARGS);
    expect(api).not.toHaveBeenCalledWith(REST_ARGS);
  });
});
