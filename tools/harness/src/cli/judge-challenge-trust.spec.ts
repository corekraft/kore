import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWriterMarker } from "../decision/index.js";
import {
  challengeMarker,
  changeWriters,
  lightPathOn,
  loopSelfChangeOn,
  readAuthors,
  readChangeCommits,
  readPr,
  trustOf,
} from "../judge/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { contextWith } from "./command-support.js";
import { challengeCommands } from "./judge-challenge-command.js";
import { failed, prNumber, repoOf } from "./judge-shared.js";
import { readTextOption } from "./text-option.js";

vi.mock("../decision/index.js");
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  challengeMarker: vi.fn(),
  lightPathOn: vi.fn(),
  loopSelfChangeOn: vi.fn(),
  changeWriters: vi.fn(),
  readAuthors: vi.fn(),
  readChangeCommits: vi.fn(),
  readPr: vi.fn(),
  trustOf: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));
vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  signedBody: vi.fn(),
}));
vi.mock("./judge-shared.js", () => ({
  failed: vi.fn(),
  prNumber: vi.fn(),
  repoOf: vi.fn(),
}));
vi.mock("./text-option.js", () => ({ readTextOption: vi.fn() }));

const HEAD = "a".repeat(40);
const AUTHOR = { session: "w1", model: "claude-haiku-5-5" };
const ENV = {
  KORE_ROLE: "challenger",
  KORE_AGENT: "c1",
  KORE_MODEL: "claude-sonnet-5-5",
};

const stderr = vi.fn();
const stdout = vi.fn();
const run = vi.fn();

async function challenge(
  env: Record<string, string> = ENV,
  options: Record<string, string> = { verdict: "agree", reason: "holds" },
) {
  const context = {
    ...contextWith(
      { env, stderr, stdout, runner: { run }, fs: {}, cwd: "/wt" },
      options,
      false,
    ),
    operand: "7",
  };
  context.deps.root = () => Promise.resolve("/wt");
  return challengeCommands["challenge"]!.run(context);
}

const said = () => stderr.mock.calls.flat().join("");

beforeEach(() => {
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
  vi.mocked(loopSelfChangeOn).mockResolvedValue(true);
  vi.mocked(lightPathOn).mockResolvedValue(false);
  vi.mocked(repoOf).mockResolvedValue("o/r");
  vi.mocked(prNumber).mockReturnValue(7);
  vi.mocked(failed).mockImplementation((_context, error) => {
    stderr((error as Error).message);
    return 1;
  });
  vi.mocked(readTextOption).mockImplementation((_names, given) =>
    Promise.resolve(
      typeof given.inline === "string"
        ? { text: given.inline }
        : { error: "A reason is needed." },
    ),
  );
  vi.mocked(readPr).mockResolvedValue({
    body: "b",
    headSha: HEAD,
    comments: [],
  } as never);
  vi.mocked(readAuthors).mockReturnValue([AUTHOR]);
  vi.mocked(readChangeCommits).mockResolvedValue([]);
  vi.mocked(changeWriters).mockReturnValue({ models: [AUTHOR.model] });
  vi.mocked(renderWriterMarker).mockReturnValue("WRITER");
  vi.mocked(challengeMarker).mockReturnValue("VERDICT");
  vi.mocked(signedBody).mockImplementation((_env, _command, body) => ({
    body: `sender\n${body}`,
  }));
  run.mockResolvedValue({ code: 0, stdout: "", stderr: "" });
});

describe("harness judge challenge counts a trusted pull request author and verdict while marker-known-authors is on", () => {
  it("refuses a pull request whose author is not trusted, and says why", async () => {
    vi.mocked(trustOf).mockResolvedValue({ owner: "owner" });
    vi.mocked(readPr).mockResolvedValue({
      author: { login: "someone", type: "User" },
      body: "b",
      headSha: HEAD,
      comments: [],
    } as never);
    expect(await challenge()).toBe(1);
    expect(said()).toContain("not a trusted account");
  });

  it("posts when the only comment that gives this verdict is from an account the filter leaves out", async () => {
    vi.mocked(trustOf).mockResolvedValue({ owner: "owner" });
    vi.mocked(readPr).mockResolvedValue({
      author: { login: "owner", type: "User" },
      body: "b",
      headSha: HEAD,
      comments: [
        {
          author: "owner",
          body: "WRITER\nVERDICT",
          createdAt: "2026-12-04T10:00:00Z",
          type: "Bot",
        },
      ],
    } as never);
    expect(await challenge()).toBe(0);
    expect(run).toHaveBeenCalled();
  });
});
