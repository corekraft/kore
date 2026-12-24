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
      html_url: "https://x/c1",
      user: { login: "stranger", type: "User" },
    },
    {
      body: "return-notice: search",
      html_url: "https://x/c2",
      user: { login: "owner", type: "User" },
    },
  ],
];

beforeEach(() => {
  vi.resetAllMocks();
});

describe("rolloutGhFor with marker-known-authors on", () => {
  it("lists only the trusted comments, through the REST read with the exact gh arguments", async () => {
    vi.mocked(markerTrustFor).mockResolvedValue({ value: { owner: "owner" } });
    run.mockResolvedValue({
      code: 0,
      stdout: JSON.stringify(PAGES),
      stderr: "",
    });
    const found = await rolloutGhFor(context(), REPO);
    if (!("value" in found)) {
      throw new Error(found.error);
    }
    expect(await found.value.listComments(7)).toEqual([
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

  it("refuses to start with the trust's reason when no ownerLogin is set", async () => {
    vi.mocked(markerTrustFor).mockResolvedValue({ error: "NO_OWNER" });
    expect(await rolloutGhFor(context(), REPO)).toEqual({ error: "NO_OWNER" });
    expect(run).not.toHaveBeenCalled();
  });
});
