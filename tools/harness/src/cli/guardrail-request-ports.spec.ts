import { beforeEach, describe, expect, it, vi } from "vitest";
import { GuardrailError } from "../guardrail/index.js";
import { markerAuthorsOn } from "../marker-author/index.js";
import { contextWith } from "./command-support.js";
import { ghPorts } from "./guardrail-request-ports.js";
import { trustedIssueComments } from "./marker-author-reads.js";
import { markerTrustOf } from "./poll-helpers.js";

vi.mock("../marker-author/index.js", () => ({
  markerAuthorsOn: vi.fn(),
}));
vi.mock("./marker-author-reads.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  trustedIssueComments: vi.fn(),
}));
vi.mock("./poll-helpers.js", () => ({
  markerTrustOf: vi.fn(),
}));

const ROOT = "/repo";
const REPO = "corekraft/kore";
const TRUST = { owner: "corekraft-owner" };

type GhResult = { code: number; stdout: string; stderr: string };

function contextReturning(
  result: GhResult = { code: 0, stdout: "", stderr: "" },
) {
  const run = vi.fn(() => Promise.resolve(result));
  return { run, context: contextWith({ runner: { run }, env: {} }) };
}

function comment(body: string) {
  return {
    body,
    createdAt: "2026-12-01T00:00:00Z",
    id: 1,
    url: "https://github.com/corekraft/kore/issues/12#issuecomment-1",
    login: "corekraft-owner",
    author: { login: "corekraft-owner", type: "User" },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("ghPorts comments with marker-known-authors on", () => {
  it("gives the request only the bodies of the trusted comments, read through the trusted REST read", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    vi.mocked(markerTrustOf).mockResolvedValue({ value: TRUST });
    vi.mocked(trustedIssueComments).mockResolvedValue({
      value: [comment("a request")],
    });
    const { run, context } = contextReturning();

    await expect(ghPorts(context, ROOT, REPO).comments("12")).resolves.toEqual([
      "a request",
    ]);
    expect(trustedIssueComments).toHaveBeenCalledWith(context, REPO, 12, TRUST);
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses with the trusted read's error when the authors cannot be read", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    vi.mocked(markerTrustOf).mockResolvedValue({ value: TRUST });
    vi.mocked(trustedIssueComments).mockResolvedValue({
      error: "the comments carry no author field",
    });
    const { context } = contextReturning();

    await expect(ghPorts(context, ROOT, REPO).comments("12")).rejects.toThrow(
      GuardrailError,
    );
    await expect(ghPorts(context, ROOT, REPO).comments("12")).rejects.toThrow(
      "the comments carry no author field",
    );
  });

  it("refuses with the trust's error when no ownerLogin is configured", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    vi.mocked(markerTrustOf).mockResolvedValue({
      error: "no ownerLogin is configured",
    });
    const { context } = contextReturning();

    await expect(ghPorts(context, ROOT, REPO).comments("12")).rejects.toThrow(
      "no ownerLogin is configured",
    );
    expect(trustedIssueComments).not.toHaveBeenCalled();
  });
});

describe("ghPorts with marker-known-authors off", () => {
  beforeEach(() => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(false);
    vi.mocked(markerTrustOf).mockResolvedValue({ value: undefined });
  });

  it("reads an issue's comment bodies through gh on the repository, and never through the trusted read", async () => {
    const { run, context } = contextReturning({
      code: 0,
      stdout: '{"comments":[{"body":"one"},{"body":"two"}]}',
      stderr: "",
    });

    await expect(ghPorts(context, ROOT, REPO).comments("223")).resolves.toEqual(
      ["one", "two"],
    );
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["issue", "view", "223", "--repo", REPO, "--json", "comments"],
      { cwd: ROOT },
    );
    expect(trustedIssueComments).not.toHaveBeenCalled();
  });

  it("posts the comment through gh and returns the URL it printed", async () => {
    const { run, context } = contextReturning({
      code: 0,
      stdout: "https://x/c1\n",
      stderr: "",
    });

    await expect(
      ghPorts(context, ROOT, REPO).comment("223", "body"),
    ).resolves.toBe("https://x/c1");
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["issue", "comment", "223", "--repo", REPO, "--body", "body"],
      { cwd: ROOT },
    );
  });

  it("names the failed gh call and how to retry, so a failure is never read as posted", async () => {
    const { context } = contextReturning({
      code: 1,
      stdout: "",
      stderr: "boom\n",
    });
    const ports = ghPorts(context, ROOT, REPO);

    await expect(ports.comment("223", "b")).rejects.toThrow(
      "gh issue comment failed for issue #223: boom. Check `gh auth status` and the issue number, then rerun the same command.",
    );
    await expect(ports.comments("223")).rejects.toThrow(
      "gh issue view failed for issue #223: boom. Check `gh auth status` and the issue number, then rerun the same command.",
    );
  });
});

describe("ghPorts reads the comments of the idea's issue as an address, a number, or text", () => {
  beforeEach(() => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    vi.mocked(markerTrustOf).mockResolvedValue({ value: TRUST });
    vi.mocked(trustedIssueComments).mockResolvedValue({ value: [] });
  });

  it.each([
    ["an address", "https://github.com/corekraft/kore/issues/12"],
    ["a number", "12"],
  ])("reads issue 12 when the idea's issue is %s", async (_name, issue) => {
    const { context } = contextReturning();
    await ghPorts(context, ROOT, REPO).comments(issue);
    expect(trustedIssueComments).toHaveBeenCalledWith(context, REPO, 12, TRUST);
  });

  it("refuses with the reason when the idea's issue names no number, and reads nothing", async () => {
    const { context } = contextReturning();
    await expect(
      ghPorts(context, ROOT, REPO).comments("not yet linked"),
    ).rejects.toThrow(
      '"not yet linked" names no issue number, so its comments cannot be read',
    );
    expect(trustedIssueComments).not.toHaveBeenCalled();
  });
});
