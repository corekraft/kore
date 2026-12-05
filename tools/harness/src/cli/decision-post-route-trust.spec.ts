import { beforeEach, describe, expect, it, vi } from "vitest";
import { markerAuthorsOn } from "../decision/index.js";
import { numberedIssue } from "../idea/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { routePorts } from "./decision-post-route.js";
import { trustedIssueComments } from "./marker-author-reads.js";
import { markerTrustOf } from "./poll-helpers.js";

vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../idea/index.js")>()),
  numberedIssue: vi.fn(),
}));
vi.mock("../decision/index.js", async (importOriginal) => ({
  DecisionError: (await importOriginal<typeof import("../decision/index.js")>())
    .DecisionError,
  markerAuthorsOn: vi.fn(),
}));
vi.mock("./marker-author-reads.js", () => ({
  trustedIssueComments: vi.fn(),
}));
vi.mock("./poll-helpers.js", () => ({ markerTrustOf: vi.fn() }));

const REPO = "corekraft/kore";
const ROOT = "/repo";
const TRUST = { owner: "junners" };

function runner() {
  return { run: vi.fn() };
}

function ports(run = runner()) {
  const context = contextWith({
    runner: run,
    fs: {},
    clock: { now: () => new Date("2026-12-05T00:00:00Z") },
  });
  return routePorts(context, ROOT, fakeLedger().ledger);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(numberedIssue).mockResolvedValue({
    number: "10",
    repo: REPO,
  } as never);
  vi.mocked(markerAuthorsOn).mockResolvedValue(true);
  vi.mocked(markerTrustOf).mockResolvedValue({ value: TRUST });
});

describe("routePorts comments with marker-known-authors on", () => {
  it("returns only the trusted comments, as bodies and URLs, read through the trusted read", async () => {
    vi.mocked(trustedIssueComments).mockResolvedValue({
      value: [
        {
          body: "VERDICT",
          id: 1,
          url: "u1",
          createdAt: "t",
          login: "kore-judge[bot]",
          author: { login: "kore-judge[bot]", type: "Bot" },
        },
      ],
    });
    const run = runner();

    await expect(ports(run).comments(10)).resolves.toEqual([
      { body: "VERDICT", url: "u1" },
    ]);
    expect(trustedIssueComments).toHaveBeenCalledWith(
      expect.anything(),
      REPO,
      10,
      TRUST,
    );
    expect(run.run).not.toHaveBeenCalled();
  });

  it("refuses, naming the issue, when the trusted read cannot read the authors", async () => {
    vi.mocked(trustedIssueComments).mockResolvedValue({
      error: "the comments carry no author field",
    });

    await expect(ports().comments(10)).rejects.toThrow(/#10.*no author field/);
  });

  it("refuses with the flag's message when the trust cannot be read", async () => {
    vi.mocked(markerTrustOf).mockResolvedValue({ error: "no ownerLogin" });

    await expect(ports().comments(10)).rejects.toThrow("no ownerLogin");
    expect(trustedIssueComments).not.toHaveBeenCalled();
  });
});

describe("routePorts comments with marker-known-authors off", () => {
  it("reads the comments through gh issue view, as before", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(false);
    vi.mocked(markerTrustOf).mockResolvedValue({ value: undefined });
    const run = runner();
    run.run.mockResolvedValue({
      code: 0,
      stdout: JSON.stringify({ comments: [{ body: "a", url: "u" }] }),
      stderr: "",
    });

    await expect(ports(run).comments(10)).resolves.toEqual([
      { body: "a", url: "u" },
    ]);
    expect(trustedIssueComments).not.toHaveBeenCalled();
  });
});
