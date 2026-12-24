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
const SONNET_AUTHOR = { session: "w2", model: "claude-sonnet-5-5" };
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

describe("harness judge challenge", () => {
  it("posts the verdict for the PR's head, naming the challenger's model", async () => {
    expect(await challenge()).toBe(0);
    expect(renderWriterMarker).toHaveBeenCalledWith({
      role: "challenger",
      session: "c1",
      model: "claude-sonnet-5-5",
    });
    expect(challengeMarker).toHaveBeenCalledWith("agree", HEAD);
    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "pr",
        "comment",
        "7",
        "--repo",
        "o/r",
        "--body",
        "sender\nWRITER\nVERDICT\nCovers the author models: claude-haiku-5-5.\nholds",
      ],
      { cwd: "/wt" },
    );
  });

  it.each([
    ["an unknown verdict", { verdict: "maybe", reason: "r" }],
    ["no reason", { verdict: "agree" }],
    ["a marker in the reason", { verdict: "agree", reason: "<!-- x -->" }],
  ])("posts nothing for %s", async (_name, options) => {
    expect(await challenge(ENV, options as Record<string, string>)).toBe(1);
    expect(run).not.toHaveBeenCalled();
  });
});

describe("harness judge challenge posts while light-path is on", () => {
  it("posts a verdict with loop-self-change off when light-path is on", async () => {
    vi.mocked(loopSelfChangeOn).mockResolvedValue(false);
    vi.mocked(lightPathOn).mockResolvedValue(true);
    expect(await challenge()).toBe(0);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe("harness judge challenge refuses", () => {
  it.each([
    [
      "both flags are off",
      () => {
        vi.mocked(loopSelfChangeOn).mockResolvedValue(false);
        vi.mocked(lightPathOn).mockResolvedValue(false);
      },
      ENV,
      "light-path",
    ],
    [
      "the session is not a challenger",
      () => {},
      { ...ENV, KORE_ROLE: "writer" },
      "challenger",
    ],
    [
      "no model is recorded",
      () => {},
      { ...ENV, KORE_MODEL: "" },
      "KORE_MODEL",
    ],
    [
      "every writer model is the challenger's",
      () => {},
      { ...ENV, KORE_MODEL: AUTHOR.model },
      "another model",
    ],
    [
      "the challenger's session is an author line's session",
      () => {},
      { ...ENV, KORE_AGENT: "w1" },
      "another session",
    ],
    [
      "the PR names no author line",
      () => vi.mocked(readAuthors).mockReturnValue([]),
      ENV,
      "pr open",
    ],
    [
      "the writers cannot be counted",
      () =>
        vi
          .mocked(changeWriters)
          .mockReturnValue({ unknown: "commit abc12345 names no known model" }),
      ENV,
      "commit abc12345",
    ],
  ])("posts nothing when %s", async (_name, arrange, env, named) => {
    arrange();
    expect(await challenge(env)).toBe(1);
    expect(said()).toContain(named);
    expect(run).not.toHaveBeenCalled();
  });
});

describe("harness judge challenge with several writer models", () => {
  beforeEach(() => {
    vi.mocked(readAuthors).mockReturnValue([AUTHOR, SONNET_AUTHOR]);
    vi.mocked(changeWriters).mockReturnValue({
      models: [AUTHOR.model, SONNET_AUTHOR.model],
    });
  });

  it("reads every author line, so a Haiku challenger posts for a Sonnet writer", async () => {
    const haiku = { ...ENV, KORE_AGENT: "c2", KORE_MODEL: AUTHOR.model };
    expect(await challenge(haiku)).toBe(0);
    expect(run).toHaveBeenCalledWith(
      "gh",
      expect.arrayContaining([
        "--body",
        "sender\nWRITER\nVERDICT\nCovers the author models: claude-sonnet-5-5.\nholds",
      ]),
      { cwd: "/wt" },
    );
  });

  it("names only the models that the verdict covers", async () => {
    expect(await challenge()).toBe(0);
    expect(run.mock.calls[0]?.[1]).toContain(
      "sender\nWRITER\nVERDICT\nCovers the author models: claude-haiku-5-5.\nholds",
    );
  });

  it("refuses a Sonnet 5.6 challenger on a change that Sonnet 5.5 wrote, as the same family, and posts nothing", async () => {
    vi.mocked(changeWriters).mockReturnValue({ models: [SONNET_AUTHOR.model] });
    const s56 = { ...ENV, KORE_AGENT: "c2", KORE_MODEL: "claude-sonnet-5-6" };
    expect(await challenge(s56)).not.toBe(0);
    expect(run.mock.calls.some(([, args]) => args.includes("--body"))).toBe(
      false,
    );
  });

  it("names a writer model that only a commit trailer names in the comment", async () => {
    vi.mocked(readAuthors).mockReturnValue([AUTHOR]);
    vi.mocked(readChangeCommits).mockResolvedValue([
      { sha: "b".repeat(40), parents: 1, message: "feat: x" },
    ]);
    vi.mocked(changeWriters).mockReturnValue({
      models: [AUTHOR.model, SONNET_AUTHOR.model],
    });
    const haiku = { ...ENV, KORE_AGENT: "c2", KORE_MODEL: AUTHOR.model };
    expect(await challenge(haiku)).toBe(0);
    expect(changeWriters).toHaveBeenCalledWith(
      [AUTHOR],
      [{ sha: "b".repeat(40), parents: 1, message: "feat: x" }],
    );
    expect(run.mock.calls[0]?.[1]).toContain(
      "sender\nWRITER\nVERDICT\nCovers the author models: claude-sonnet-5-5.\nholds",
    );
  });
});

describe("harness judge challenge reports a failed post", () => {
  it("names the gh failure when the comment does not post", async () => {
    run.mockResolvedValue({ code: 1, stdout: "", stderr: "boom" });
    expect(await challenge()).toBe(1);
    expect(said()).toContain("boom");
  });
});

describe("harness judge challenge reruns", () => {
  it("posts nothing when its newest comment already gives this verdict", async () => {
    vi.mocked(readPr).mockResolvedValue({
      body: "b",
      headSha: HEAD,
      comments: [{ body: "WRITER\nVERDICT" }],
    } as never);
    expect(await challenge()).toBe(0);
    expect(run).not.toHaveBeenCalled();
  });

  it("names a missing main checkout, not the flag", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(undefined);
    expect(await challenge()).toBe(1);
    expect(said()).toContain("main checkout");
  });
});

describe("harness judge challenge under --json", () => {
  it("prints one object naming the verdict and head", async () => {
    const context = {
      ...contextWith(
        { env: ENV, stderr, stdout, runner: { run }, fs: {}, cwd: "/wt" },
        { verdict: "agree", reason: "holds" },
        true,
      ),
      operand: "7",
    };
    context.deps.root = () => Promise.resolve("/wt");
    await challengeCommands["challenge"]!.run(context);
    expect(stdout).toHaveBeenLastCalledWith(
      `${JSON.stringify({ pr: 7, verdict: "agree", head: HEAD, posted: true })}\n`,
    );
  });
});

describe("harness judge challenge summary", () => {
  it("says the verdict covers each writer model other than the challenger's", () => {
    expect(challengeCommands["challenge"]!.summary).toBe(
      "give the challenger's verdict on a self-change PR, covering each writer model other than the challenger's own",
    );
  });
});
