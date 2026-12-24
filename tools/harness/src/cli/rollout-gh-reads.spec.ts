import { beforeEach, describe, expect, it, vi } from "vitest";
import { contextWith } from "./command-support.js";
import { markerTrustFor } from "./poll-helpers.js";
import { rolloutGhFor } from "./rollout-gh-reads.js";

vi.mock("./poll-helpers.js", () => ({ markerTrustFor: vi.fn() }));

const REPO = "corekraft/kore";
const run = vi.fn();
const context = () => contextWith({ runner: { run } });

const PAGES = [
  [
    {
      body: "return-notice: cart",
      created_at: "t",
      html_url: "https://x/c1",
      user: { login: "stranger", type: "User" },
    },
    {
      body: "return-notice: search",
      created_at: "u",
      html_url: "https://x/c2",
      user: { login: "owner", type: "User" },
    },
  ],
];

async function listed(ticket: number) {
  const found = await rolloutGhFor(context(), REPO);
  if ("error" in found) {
    throw new Error(found.error);
  }
  return found.value.listComments(ticket);
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("rolloutGhFor with marker-known-authors on", () => {
  beforeEach(() => {
    vi.mocked(markerTrustFor).mockResolvedValue({ value: { owner: "owner" } });
  });

  it("lists only the comments of trusted accounts, read through the REST comments read", async () => {
    run.mockResolvedValue({
      code: 0,
      stdout: JSON.stringify(PAGES),
      stderr: "",
    });
    expect(await listed(7)).toEqual([
      { url: "https://x/c2", body: "return-notice: search" },
    ]);
    expect(run.mock.calls).toEqual([
      [
        "gh",
        [
          "api",
          "repos/corekraft/kore/issues/7/comments",
          "--paginate",
          "--slurp",
        ],
      ],
    ]);
  });

  it("refuses to list with the reason when a comment carries no author", async () => {
    run.mockResolvedValue({
      code: 0,
      stdout: JSON.stringify([[{ body: "return-notice: cart" }]]),
      stderr: "",
    });
    await expect(listed(7)).rejects.toThrow(
      "the comments carry no author field",
    );
  });

  it("refuses to start with the trust's reason when no ownerLogin is set", async () => {
    vi.mocked(markerTrustFor).mockResolvedValue({ error: "NO_OWNER" });
    expect(await rolloutGhFor(context(), REPO)).toEqual({ error: "NO_OWNER" });
    expect(run).not.toHaveBeenCalled();
  });
});

describe("rolloutGhFor with marker-known-authors off", () => {
  it("lists the comments through gh issue view, with no REST read", async () => {
    vi.mocked(markerTrustFor).mockResolvedValue({ value: undefined });
    run.mockResolvedValue({
      code: 0,
      stdout: JSON.stringify({ comments: [{ url: "u", body: "b" }] }),
      stderr: "",
    });
    expect(await listed(7)).toEqual([{ url: "u", body: "b" }]);
    expect(run.mock.calls).toEqual([
      ["gh", ["issue", "view", "7", "--repo", REPO, "--json", "comments"]],
    ]);
  });
});
