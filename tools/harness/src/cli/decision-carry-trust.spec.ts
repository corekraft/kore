import { beforeEach, describe, expect, it, vi } from "vitest";
import { carriedRound } from "../decision/index.js";
import { ghJson } from "../ledger/index.js";
import { contextWith } from "./command-support.js";
import { authoredIssueView, carriedOfPort } from "./decision-carry.js";
import { roundPorts } from "./decision-post-dedupe.js";
import { trustedIssueComments } from "./marker-author-reads.js";

vi.mock("../decision/index.js", () => ({
  markerAuthorsOn: vi.fn(() => Promise.resolve(false)),
  DecisionError: class extends Error {},
  carriedRound: vi.fn(),
}));
vi.mock("../ledger/index.js", () => ({ ghJson: vi.fn() }));
vi.mock("./decision-post-dedupe.js", () => ({ roundPorts: vi.fn() }));
vi.mock("./marker-author-reads.js", () => ({
  trustedIssueComments: vi.fn(),
}));

const REPO = "corekraft/kore";
const TRUST = { owner: "junners" };
const LEDGER = { listOfKind: vi.fn() };
const CONTEXT = contextWith({ runner: { run: vi.fn() } }, {}, false);

const authored = (body: string, url: string) => ({
  id: 1,
  body,
  url,
  createdAt: "t",
  login: "kore-judge[bot]",
  author: { login: "kore-judge[bot]", type: "Bot" },
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(roundPorts).mockImplementation((_ledger, comments) => ({
    comments,
    supersededBriefs: vi.fn(),
  }));
});

describe("authoredIssueView", () => {
  it("reads the named fields through gh issue view and adds the trusted comments", async () => {
    vi.mocked(ghJson).mockResolvedValue({ body: "a brief" });
    vi.mocked(trustedIssueComments).mockResolvedValue({
      value: [authored("VERDICT", "u1")],
    });

    await expect(
      authoredIssueView(CONTEXT, REPO, 10, "body", TRUST),
    ).resolves.toEqual({
      value: { body: "a brief", comments: [authored("VERDICT", "u1")] },
    });
    expect(ghJson).toHaveBeenCalledWith(expect.anything(), "issue view", [
      "issue",
      "view",
      "10",
      "--repo",
      REPO,
      "--json",
      "body",
    ]);
    expect(trustedIssueComments).toHaveBeenCalledWith(CONTEXT, REPO, 10, TRUST);
  });

  it("passes on gh's message when the issue cannot be read", async () => {
    vi.mocked(ghJson).mockResolvedValue("gh issue view failed");

    await expect(
      authoredIssueView(CONTEXT, REPO, 10, "body", TRUST),
    ).resolves.toEqual({ error: "gh issue view failed" });
    expect(trustedIssueComments).not.toHaveBeenCalled();
  });

  it("passes on the trusted read's error", async () => {
    vi.mocked(ghJson).mockResolvedValue({ body: "a brief" });
    vi.mocked(trustedIssueComments).mockResolvedValue({
      error: "the comments carry no type field",
    });

    await expect(
      authoredIssueView(CONTEXT, REPO, 10, "body", TRUST),
    ).resolves.toEqual({ error: "the comments carry no type field" });
  });
});

describe("carriedOfPort with marker-known-authors", () => {
  it("gives the rounds only the trusted comments, read through the trusted read", async () => {
    vi.mocked(ghJson).mockResolvedValue({ body: "a brief" });
    vi.mocked(trustedIssueComments).mockResolvedValue({
      value: [authored("VERDICT", "u1")],
    });
    vi.mocked(carriedRound).mockResolvedValue(undefined);

    await carriedOfPort(CONTEXT, REPO, LEDGER, false, TRUST)(10);
    const comments = vi.mocked(roundPorts).mock.calls[0]?.[1];
    expect(await comments?.(10)).toEqual([{ body: "VERDICT", url: "u1" }]);
  });

  it("turns an unreadable chain into a refusal, naming the issue", async () => {
    vi.mocked(ghJson).mockResolvedValue({ body: "a brief" });
    vi.mocked(trustedIssueComments).mockResolvedValue({
      error: "the comments carry no author field",
    });
    vi.mocked(carriedRound).mockImplementation(async (ports) => {
      await ports.body(10);
      return undefined;
    });

    await expect(
      carriedOfPort(CONTEXT, REPO, LEDGER, false, TRUST)(10),
    ).resolves.toMatchObject({
      error: expect.stringContaining("#10"),
    });
  });
});
