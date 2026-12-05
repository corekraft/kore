import { beforeEach, describe, expect, it, vi } from "vitest";
import { markerAuthorsOn } from "../decision/index.js";
import { contextWith } from "./command-support.js";
import { openIssueIo } from "./approve-gh.js";
import { repoOf } from "./judge-shared.js";
import { trustedIssueComments } from "./marker-author-reads.js";
import { markerTrustOf } from "./poll-helpers.js";

vi.mock("../decision/index.js", () => ({ markerAuthorsOn: vi.fn() }));
vi.mock("./judge-shared.js", () => ({ repoOf: vi.fn() }));
vi.mock("./marker-author-reads.js", () => ({
  trustedIssueComments: vi.fn(),
}));
vi.mock("./poll-helpers.js", () => ({ markerTrustOf: vi.fn() }));

const REPO = "corekraft/kore";
const TRUST = { owner: "junners" };

function context(stdout = JSON.stringify({ comments: [{ body: "gh body" }] })) {
  const run = vi.fn(() => Promise.resolve({ code: 0, stdout, stderr: "" }));
  return contextWith({
    runner: { run },
    root: () => Promise.resolve("/repo"),
    fs: {},
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(repoOf).mockResolvedValue(REPO);
});

describe("openIssueIo comments with marker-known-authors on", () => {
  it("gives the approval dedupe only the trusted comments' bodies", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    vi.mocked(markerTrustOf).mockResolvedValue({ value: TRUST });
    vi.mocked(trustedIssueComments).mockResolvedValue({
      value: [
        {
          body: "approved",
          id: 1,
          url: "u",
          createdAt: "t",
          login: "junners",
          author: { login: "junners", type: "User" },
        },
      ],
    });

    const io = await openIssueIo(context());

    await expect(io.comments(12)).resolves.toEqual(["approved"]);
    expect(trustedIssueComments).toHaveBeenCalledWith(
      expect.anything(),
      REPO,
      12,
      TRUST,
    );
  });

  it("refuses with an approve error naming the issue when the authors cannot be read", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    vi.mocked(markerTrustOf).mockResolvedValue({ value: TRUST });
    vi.mocked(trustedIssueComments).mockResolvedValue({
      error: "the comments carry no author field",
    });

    const io = await openIssueIo(context());

    await expect(io.comments(12)).rejects.toThrow(/#12.*no author field/);
  });

  it("refuses with the flag's message when the trust cannot be read", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    vi.mocked(markerTrustOf).mockResolvedValue({ error: "no ownerLogin" });

    const io = await openIssueIo(context());

    await expect(io.comments(12)).rejects.toThrow("no ownerLogin");
    expect(trustedIssueComments).not.toHaveBeenCalled();
  });
});

describe("openIssueIo comments with marker-known-authors off", () => {
  it("reads the comments through gh issue view, as before", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(false);
    vi.mocked(markerTrustOf).mockResolvedValue({ value: undefined });

    const io = await openIssueIo(context());

    await expect(io.comments(12)).resolves.toEqual(["gh body"]);
    expect(trustedIssueComments).not.toHaveBeenCalled();
  });
});
