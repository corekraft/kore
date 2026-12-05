import { beforeEach, describe, expect, it, vi } from "vitest";
import { contextWith } from "./command-support.js";
import { authoredCommentsOf } from "./authored-comments.js";
import { trustedResumePortsOf } from "./plan-resume-gh.js";
import { succeeded } from "./plan-ranking-ask.js";

vi.mock("./authored-comments.js", () => ({
  authoredCommentsOf: vi.fn(),
}));
vi.mock("./plan-ranking-ask.js", () => ({
  succeeded: vi.fn(),
}));

const ROOT = "/repo";
const ISSUE = { number: "9", repo: "corekraft/kore" };

function context(stdout = "") {
  const run = vi.fn(() => Promise.resolve({ code: 0, stdout, stderr: "" }));
  return contextWith({ runner: { run }, env: {} });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("trustedResumePortsOf comments with marker-known-authors on", () => {
  it("gives the resume ports only the trusted comments' ids and bodies", async () => {
    vi.mocked(authoredCommentsOf).mockResolvedValue({
      value: [
        {
          id: 3,
          body: "Resume",
          createdAt: "t",
          url: "u",
          login: "kore-writer[bot]",
          author: { login: "kore-writer[bot]", type: "Bot" },
        },
      ],
    });

    await expect(
      trustedResumePortsOf(context(), ROOT, ISSUE).comments(),
    ).resolves.toEqual([{ id: 3, body: "Resume" }]);
  });

  it("refuses, with the authors' read's message, when the authors cannot be read", async () => {
    vi.mocked(authoredCommentsOf).mockResolvedValue({
      error: "the comments carry no type field",
    });

    await expect(
      trustedResumePortsOf(context(), ROOT, ISSUE).comments(),
    ).rejects.toThrow("the comments carry no type field");
  });
});

describe("trustedResumePortsOf comments with marker-known-authors off", () => {
  it("reads the comments through gh, as the plain ports do", async () => {
    vi.mocked(authoredCommentsOf).mockResolvedValue({ value: undefined });
    vi.mocked(succeeded).mockImplementation((done) => done.stdout);
    const ctx = context(JSON.stringify({ id: 4, body: "Resume" }));

    await expect(
      trustedResumePortsOf(ctx, ROOT, ISSUE).comments(),
    ).resolves.toEqual([{ id: 4, body: "Resume" }]);
  });
});
