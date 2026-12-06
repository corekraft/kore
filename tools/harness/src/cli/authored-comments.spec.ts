import { beforeEach, describe, expect, it, vi } from "vitest";
import { markerAuthorsOn } from "../decision/index.js";
import { contextWith } from "./command-support.js";
import { authoredCommentsOf } from "./authored-comments.js";
import { trustedIssueComments } from "./marker-author-reads.js";
import { markerTrustOf } from "./poll-helpers.js";

vi.mock("../decision/index.js", () => ({ markerAuthorsOn: vi.fn() }));
vi.mock("./marker-author-reads.js", () => ({ trustedIssueComments: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({ markerTrustOf: vi.fn() }));

const REPO = "corekraft/kore";
const TRUST = { owner: "junners" };
const COMMENT = {
  id: 5,
  body: "approved",
  createdAt: "t",
  url: "u",
  login: "junners",
  author: { login: "junners", type: "User" },
};

function context() {
  return contextWith({
    root: () => Promise.resolve("/repo"),
    fs: {},
    runner: { run: vi.fn() },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(markerAuthorsOn).mockResolvedValue(true);
});

describe("authoredCommentsOf with marker-known-authors on", () => {
  it("reads the comments through the trusted read, with the configured owner", async () => {
    vi.mocked(markerTrustOf).mockResolvedValue({ value: TRUST });
    vi.mocked(trustedIssueComments).mockResolvedValue({ value: [COMMENT] });

    await expect(authoredCommentsOf(context(), REPO, 12)).resolves.toEqual({
      value: [COMMENT],
    });
    expect(trustedIssueComments).toHaveBeenCalledWith(
      expect.anything(),
      REPO,
      12,
      TRUST,
    );
  });

  it("passes on the trusted read's refusal", async () => {
    vi.mocked(markerTrustOf).mockResolvedValue({ value: TRUST });
    vi.mocked(trustedIssueComments).mockResolvedValue({
      error: "the comments carry no author field",
    });

    await expect(authoredCommentsOf(context(), REPO, 12)).resolves.toEqual({
      error: "the comments carry no author field",
    });
  });

  it("passes on the trust's refusal and reads no comments", async () => {
    vi.mocked(markerTrustOf).mockResolvedValue({ error: "no ownerLogin" });

    await expect(authoredCommentsOf(context(), REPO, 12)).resolves.toEqual({
      error: "no ownerLogin",
    });
    expect(trustedIssueComments).not.toHaveBeenCalled();
  });

  it("asks the trust read for the flag the local overlay gives", async () => {
    vi.mocked(markerTrustOf).mockResolvedValue({ value: TRUST });
    vi.mocked(trustedIssueComments).mockResolvedValue({ value: [] });

    await authoredCommentsOf(context(), REPO, 12);

    expect(markerTrustOf).toHaveBeenCalledWith(expect.anything(), true);
  });
});

describe("authoredCommentsOf with marker-known-authors off", () => {
  it("gives no bodies and reads no comments, so the caller keeps its own read", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(false);
    vi.mocked(markerTrustOf).mockResolvedValue({ value: undefined });

    await expect(authoredCommentsOf(context(), REPO, 12)).resolves.toEqual({
      value: undefined,
    });
    expect(markerTrustOf).toHaveBeenCalledWith(expect.anything(), false);
    expect(trustedIssueComments).not.toHaveBeenCalled();
  });
});
