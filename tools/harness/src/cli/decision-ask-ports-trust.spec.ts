import { beforeEach, describe, expect, it, vi } from "vitest";
import { DecisionError } from "../decision/index.js";
import { contextWith } from "./command-support.js";
import { askPorts } from "./decision-ask-ports.js";
import { readIssue } from "./decision-ask-read.js";
import { authoredCommentsOf } from "./authored-comments.js";

vi.mock("../decision/index.js", () => ({
  DecisionError: class extends Error {},
}));
vi.mock("./decision-ask-read.js", () => ({ readIssue: vi.fn() }));
vi.mock("./authored-comments.js", () => ({ authoredCommentsOf: vi.fn() }));
vi.mock("../idea/index.js", () => ({
  IdeaRepository: class {},
  issueTarget: vi.fn(),
  numberedIssue: vi.fn(),
}));

const TARGET = { number: "12", repo: "corekraft/kore" };
const ISSUE = { body: "a brief", comments: [{ body: "unsigned", url: "u0" }] };

function ports() {
  const context = contextWith({
    runner: { run: vi.fn() },
    root: () => Promise.resolve("/repo"),
    fs: {},
  });
  return askPorts(context, "/repo", {} as never);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readIssue).mockResolvedValue(ISSUE);
});

describe("askPorts read with marker-known-authors on", () => {
  it("gives the brief's body and only the trusted comments' bodies and URLs", async () => {
    vi.mocked(authoredCommentsOf).mockResolvedValue({
      value: [
        {
          id: 3,
          body: "VERDICT",
          url: "u3",
          createdAt: "t",
          login: "kore-judge[bot]",
          author: null,
        },
      ],
    });

    await expect(ports().read(TARGET)).resolves.toEqual({
      body: "a brief",
      comments: [{ body: "VERDICT", url: "u3" }],
    });
  });

  it("refuses with the authors' read's message, naming no comment that was read", async () => {
    vi.mocked(authoredCommentsOf).mockResolvedValue({
      error: "the comments carry no author field",
    });

    await expect(ports().read(TARGET)).rejects.toThrow(DecisionError);
    await expect(ports().read(TARGET)).rejects.toThrow(
      "the comments carry no author field",
    );
  });
});

describe("askPorts read with marker-known-authors off", () => {
  it("gives the issue as readIssue reads it, unchanged", async () => {
    vi.mocked(authoredCommentsOf).mockResolvedValue({ value: undefined });

    await expect(ports().read(TARGET)).resolves.toEqual(ISSUE);
  });
});
