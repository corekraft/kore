import { beforeEach, describe, expect, it, vi } from "vitest";
import { runNoneReplay } from "../judge/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { declarationCommands } from "./judge-declaration-command.js";
import { requireFreshBundle } from "./judge-freshness.js";
import { targetOf } from "./judge-target.js";

vi.mock("./judge-freshness.js", () => ({ requireFreshBundle: vi.fn() }));
vi.mock("./judge-target.js", () => ({
  targetOf: vi.fn(async () => ({
    mode: "repo",
    repo: "corekraft/kore",
    origin: "corekraft/kore",
  })),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  runNoneReplay: vi.fn(),
}));

const PASS = {
  generatedAt: "2026-12-07T00:00:00.000Z",
  scanned: 300,
  matches: [1, 2, 3],
  labels: { 1: "fix" as const, 2: "fix" as const, 3: "fix" as const },
  reverted: [],
  result: "pass" as const,
  reasons: [],
};

const FAILED = 1;

function command(): Command {
  const found = declarationCommands["replay-none"];
  if (found === undefined) {
    throw new Error("the declaration commands have no replay-none command");
  }
  return found;
}

function contextFor(
  options: Record<string, string | boolean>,
  labels = '{"1": "fix", "2": "fix", "3": "fix"}',
  json = false,
) {
  const fake = fakeContext({ options, json });
  const readFile = vi.fn(async () => labels);
  const deps = { ...fake.deps, fs: { ...fake.deps.fs, readFile } };
  const context: CommandContext = { ...fake.context, deps };
  return { context, out: fake.out, err: fake.err, readFile };
}

beforeEach(() => {
  vi.mocked(runNoneReplay).mockResolvedValue({
    record: PASS,
    path: "/repo/.kore/judge/none-replay.json",
  });
});

describe("judge replay-none refuses a run it cannot take", () => {
  it("refuses a run with no labels file, and names the option", async () => {
    const { context, err } = contextFor({});
    expect(await command().run(context)).toBe(FAILED);
    expect(err()).toContain("Missing --labels");
    expect(runNoneReplay).not.toHaveBeenCalled();
  });

  it("refuses a limit that is not a positive whole number", async () => {
    const { context, err } = contextFor({ labels: "labels.json", limit: "0" });
    expect(await command().run(context)).toBe(FAILED);
    expect(err()).toContain("--limit must be a positive whole number");
    expect(runNoneReplay).not.toHaveBeenCalled();
  });

  it("refuses a labels file that names a label the rule does not take", async () => {
    const { context, err } = contextFor(
      { labels: "labels.json" },
      '{"1": "maybe"}',
    );
    expect(await command().run(context)).toBe(FAILED);
    expect(err()).toContain('"maybe"');
    expect(runNoneReplay).not.toHaveBeenCalled();
  });
});

describe("judge replay-none runs over the window and reports the verdict", () => {
  it("runs over the 300 merged pull requests by default, with the labels read from the file", async () => {
    const { context } = contextFor({ labels: "labels.json" });
    expect(await command().run(context)).toBe(0);
    expect(requireFreshBundle).toHaveBeenCalled();
    expect(targetOf).toHaveBeenCalled();
    expect(runNoneReplay).toHaveBeenCalledWith(
      expect.anything(),
      "/repo",
      "corekraft/kore",
      expect.objectContaining({
        limit: 300,
        labels: { 1: "fix", 2: "fix", 3: "fix" },
      }),
    );
  });

  it("prints the verdict and the path of its record, and exits 0 on pass", async () => {
    const { context, out } = contextFor({ labels: "labels.json" });
    expect(await command().run(context)).toBe(0);
    expect(out()).toContain("replay of judge-pattern-none: pass");
    expect(out()).toContain("record: /repo/.kore/judge/none-replay.json");
  });

  it("exits 1 when the replay records a fail, and names its reason", async () => {
    vi.mocked(runNoneReplay).mockResolvedValue({
      record: {
        ...PASS,
        result: "fail",
        reasons: ["pull request 2 adds new behaviour"],
      },
      path: "/repo/.kore/judge/none-replay.json",
    });
    const { context, out } = contextFor({ labels: "labels.json" });
    expect(await command().run(context)).toBe(FAILED);
    expect(out()).toContain("pull request 2 adds new behaviour");
  });

  it("prints the record as one JSON object with --json", async () => {
    const { context, out } = contextFor(
      { labels: "labels.json" },
      undefined,
      true,
    );
    expect(await command().run(context)).toBe(0);
    expect(JSON.parse(out())).toMatchObject({ result: "pass", scanned: 300 });
  });
});

describe("judge replay-none names a labels file it cannot read", () => {
  it("names the file and the read failure, and runs nothing", async () => {
    const fake = fakeContext({ options: { labels: "labels.json" } });
    const readFile = vi.fn(async () => {
      throw new Error("ENOENT: no such file or directory");
    });
    const context: CommandContext = {
      ...fake.context,
      deps: { ...fake.deps, fs: { ...fake.deps.fs, readFile } },
    };
    expect(await command().run(context)).toBe(FAILED);
    expect(fake.err()).toContain("Cannot read the labels file labels.json");
    expect(runNoneReplay).not.toHaveBeenCalled();
  });
});
