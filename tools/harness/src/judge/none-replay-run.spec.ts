import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { runNoneReplay } from "./none-replay-run.js";
import { gh, readPr } from "./pr-read.js";
import { hintsOf } from "./precheck-pattern.js";
import { assess } from "./verdict.js";

vi.mock("./pr-read.js", () => ({
  apiFor: vi.fn(() => vi.fn()),
  gh: vi.fn(),
  readDiff: vi.fn(async () => ({ local: false, text: "" })),
  readPr: vi.fn(),
}));
vi.mock("./manifest-source.js", () => ({
  withManifestSides: vi.fn(async (files: unknown[]) => files),
}));
vi.mock("./precheck-pattern.js", () => ({ hintsOf: vi.fn() }));
vi.mock("./verdict.js", () => ({ assess: vi.fn() }));

const LIST = JSON.stringify([
  { number: 3, title: "fix(a): three" },
  { number: 2, title: "fix(a): two" },
  { number: 1, title: "fix(a): one" },
]);

beforeEach(() => {
  vi.mocked(readPr).mockImplementation(
    async (_c, _r, _repo, pr) =>
      ({ number: pr, baseSha: "base", headSha: "head" }) as never,
  );
  vi.mocked(hintsOf).mockImplementation(async (_p, _a, _r, view) => ({
    number: (view as unknown as { number: number }).number,
  }));
});

function memoryContext() {
  const files = new Map<string, string>();
  const context = {
    deps: {
      fs: {
        writeFile: async (path: string, content: string) => {
          files.set(path, content);
        },
      },
    },
  } as unknown as CommandContext;
  return { context, files };
}

describe("runNoneReplay reads the window, matches each pull request and records the verdict", () => {
  it("lists the newest merged pull requests up to the window, with their numbers and titles", async () => {
    vi.mocked(gh).mockResolvedValue(LIST);
    vi.mocked(hintsOf).mockResolvedValue({});
    vi.mocked(assess).mockReturnValue({
      patternMatches: true,
      clusterFacing: false,
      unverified: [],
    });
    const { context } = memoryContext();
    await runNoneReplay(context, "/repo", "corekraft/kore", {
      limit: 3,
      labels: { 1: "fix", 2: "fix", 3: "fix" },
      generatedAt: "2026-12-07T00:00:00.000Z",
    });
    expect(gh).toHaveBeenCalledWith(
      context,
      "/repo",
      "corekraft/kore",
      [
        "pr",
        "list",
        "--state",
        "merged",
        "--limit",
        "3",
        "--json",
        "number,title",
      ],
      0,
    );
  });

  it("runs the none rule on each merged pull request and counts only the matches", async () => {
    vi.mocked(gh).mockResolvedValue(LIST);
    vi.mocked(readPr).mockImplementation(
      async (_c, _r, _repo, pr) =>
        ({
          number: pr,
        }) as never,
    );
    vi.mocked(hintsOf).mockImplementation(async (_p, _a, _r, view) => ({
      number: (view as unknown as { number: number }).number,
    }));
    vi.mocked(assess).mockImplementation(
      (_p, hints) =>
        ({
          patternMatches: (hints as { number: number }).number !== 2,
          clusterFacing: false,
          unverified: [],
        }) as ReturnType<typeof assess>,
    );
    const { context } = memoryContext();
    const { record } = await runNoneReplay(context, "/repo", "corekraft/kore", {
      limit: 3,
      labels: { 1: "fix", 3: "fix" },
      generatedAt: "2026-12-07T00:00:00.000Z",
    });
    expect(record).toMatchObject({
      scanned: 3,
      matches: [3, 1],
      result: "widen",
    });
  });
});

describe("runNoneReplay writes the record under the checkout", () => {
  it("writes the record under the checkout and returns the path it wrote", async () => {
    vi.mocked(gh).mockResolvedValue(LIST);
    vi.mocked(assess).mockReturnValue({
      patternMatches: true,
      clusterFacing: false,
      unverified: [],
    });
    const { context, files } = memoryContext();
    const { path, record } = await runNoneReplay(
      context,
      "/repo",
      "corekraft/kore",
      {
        limit: 3,
        labels: { 1: "fix", 2: "fix", 3: "fix" },
        generatedAt: "2026-12-07T00:00:00.000Z",
      },
    );
    expect(path).toBe("/repo/.kore/judge/none-replay.json");
    expect(JSON.parse(files.get(path) ?? "null")).toEqual(record);
  });
});
