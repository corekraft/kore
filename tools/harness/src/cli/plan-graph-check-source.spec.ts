import { beforeEach, describe, expect, it, vi } from "vitest";
import { readGraphIssues, type IssueInput } from "../plan/index.js";
import { CommandError } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { issuesOf, sourceOf } from "./plan-graph-check-source.js";
import { draftIssues } from "./plan-graph-check-draft.js";
import { repoName } from "./queue-gh.js";

// The source of `plan graph-check`: which graph a command reads (ADR 0192). The graph reader, the
// draft reader and the repository lookup are each another unit's (ADR 0098), so this spec fixes
// what each is asked for and what the command refuses.
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readGraphIssues: vi.fn(),
}));
vi.mock("./plan-graph-check-draft.js", () => ({ draftIssues: vi.fn() }));
vi.mock("./queue-gh.js", () => ({ repoName: vi.fn() }));

const ISSUES: IssueInput[] = [
  { number: 11, state: "open", labels: [], body: "", blockedBy: [] },
];

function contextFor(
  flags: Record<string, string | boolean>,
  operand?: string,
  files: Record<string, string> = {},
) {
  const runner = { run: vi.fn() };
  const readFile = vi.fn((path: string) => {
    const text = files[path];
    return text === undefined
      ? Promise.reject(new Error(`ENOENT: no such file ${path}`))
      : Promise.resolve(text);
  });
  const context = contextWith(
    {
      runner,
      root: () => Promise.resolve("/repo"),
      cwd: "/work",
      fs: { readFile },
      stdout: () => undefined,
      stderr: () => undefined,
    },
    flags,
    false,
    operand,
  );
  return { context, runner, readFile };
}

beforeEach(() => {
  vi.mocked(repoName).mockResolvedValue("corekraft/kore");
  vi.mocked(readGraphIssues).mockResolvedValue(ISSUES);
  vi.mocked(draftIssues).mockReturnValue(ISSUES);
});

describe("plan graph-check source: which graph a command names", () => {
  it("names a feature by its parent issue number", () => {
    expect(sourceOf(contextFor({}, "2154").context)).toEqual({
      kind: "feature",
      parent: 2154,
    });
  });

  it("names every open issue under --all, and a draft under --from", () => {
    expect(sourceOf(contextFor({ all: true }).context)).toEqual({
      kind: "open",
    });
    expect(sourceOf(contextFor({ from: "d.json" }).context)).toEqual({
      kind: "draft",
      file: "d.json",
    });
  });

  it("refuses --all with a feature number, and with --from, naming what to leave out", () => {
    expect(() => sourceOf(contextFor({ all: true }, "10").context)).toThrow(
      /--all or a feature, not both/,
    );
    expect(() =>
      sourceOf(contextFor({ all: true, from: "d.json" }).context),
    ).toThrow(/--all or --from <file>, not both/);
  });

  it("refuses a --from that is not a path, naming the draft file it needs", () => {
    expect(() => sourceOf(contextFor({ from: true }).context)).toThrow(
      CommandError,
    );
  });

  it("refuses no feature and no flag, naming --all as a way to read the whole graph", () => {
    expect(() => sourceOf(contextFor({}).context)).toThrow(
      /graph-check --all` for the whole open graph/,
    );
  });

  it("refuses a feature number that is not a positive whole number", () => {
    expect(() => sourceOf(contextFor({}, "0").context)).toThrow(
      /Missing or invalid feature/,
    );
  });
});

describe("plan graph-check source: the issues each source reads", () => {
  it("reads every open issue through the reader for --all, in the repository", async () => {
    const { context, runner } = contextFor({});
    await expect(issuesOf(context, { kind: "open" })).resolves.toEqual(ISSUES);
    expect(repoName).toHaveBeenCalledWith(expect.anything(), "/repo");
    expect(readGraphIssues).toHaveBeenCalledWith(runner, "corekraft/kore", {
      kind: "open",
    });
  });

  it("reads a feature's graph for a parent, with no open-issue read", async () => {
    const { context, runner } = contextFor({}, "2154");
    await issuesOf(context, { kind: "feature", parent: 2154 });
    expect(readGraphIssues).toHaveBeenCalledWith(runner, "corekraft/kore", {
      kind: "feature",
      parent: 2154,
    });
  });

  it("reads a draft from the working directory, with no GitHub call", async () => {
    const { context, readFile, runner } = contextFor(
      { from: "d.json" },
      undefined,
      { "/work/d.json": '{"nodes": []}' },
    );
    await expect(
      issuesOf(context, { kind: "draft", file: "d.json" }),
    ).resolves.toEqual(ISSUES);
    expect(readFile).toHaveBeenCalledWith("/work/d.json");
    expect(draftIssues).toHaveBeenCalledWith('{"nodes": []}');
    expect(repoName).not.toHaveBeenCalled();
    expect(runner.run).not.toHaveBeenCalled();
  });

  it("names the draft path it cannot read", async () => {
    const { context } = contextFor({ from: "missing.json" });
    await expect(
      issuesOf(context, { kind: "draft", file: "missing.json" }),
    ).rejects.toThrow(/Cannot read the draft graph \/work\/missing\.json/);
  });
});
