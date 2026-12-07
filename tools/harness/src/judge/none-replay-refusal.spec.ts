import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { listMerged, replayRecord, writeNoneReplay } from "./none-replay.js";
import { ruleFilesOf } from "./none-rule.js";
import { runNoneReplay } from "./none-replay-run.js";
import { readDiff, readPr } from "./pr-read.js";
import { hintsOf } from "./precheck-pattern.js";

vi.mock("./diff.js", () => ({ parseDiff: vi.fn(() => []) }));
vi.mock("./manifest-source.js", () => ({ withManifestSides: vi.fn() }));
vi.mock("./precheck-pattern.js", () => ({ hintsOf: vi.fn() }));
vi.mock("./pr-read.js", () => ({
  apiFor: vi.fn(() => vi.fn()),
  readDiff: vi.fn(),
  readPr: vi.fn(),
}));
vi.mock("./verdict.js", () => ({
  assess: vi.fn(() => ({ patternMatches: true })),
}));
vi.mock("./none-replay.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./none-replay.js")>()),
  listMerged: vi.fn(),
  replayRecord: vi.fn(),
  writeNoneReplay: vi.fn(),
}));
vi.mock("./none-rule.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./none-rule.js")>()),
  ruleFilesOf: vi.fn(async () => ({})),
}));

const ROOT = "/repo";
const OPTIONS = {
  limit: 300,
  labels: {},
  generatedAt: "2026-12-07T00:00:00.000Z",
  bundled: {},
};
const context = { deps: { fs: {} } } as unknown as CommandContext;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listMerged).mockResolvedValue([{ number: 7, title: "fix(a): b" }]);
  vi.mocked(readPr).mockResolvedValue({ number: 7 } as never);
  vi.mocked(readDiff).mockResolvedValue({ local: false, text: "" } as never);
});

describe("runNoneReplay: a closed issue that cannot be read stops the replay", () => {
  it("throws the cause and records nothing when a match's closed issue cannot be read", async () => {
    vi.mocked(replayRecord).mockImplementation(async ({ matchOf }) => {
      await matchOf(7);
      throw new Error("replayRecord should not finish");
    });
    vi.mocked(hintsOf).mockResolvedValue({
      closedIssues: [
        {
          ref: "corekraft/kore#3650",
          own: true,
          labels: undefined,
          cause: "gh could not reach the issue",
        },
      ],
    } as never);

    await expect(
      runNoneReplay(context, ROOT, "corekraft/kore", OPTIONS),
    ).rejects.toThrow(/gh could not reach the issue/);
    expect(writeNoneReplay).not.toHaveBeenCalled();
  });
});

describe("runNoneReplay: the replay refuses sources that differ from the built bundle", () => {
  it("refuses before it reads GitHub, and names the source that differs", async () => {
    vi.mocked(ruleFilesOf).mockResolvedValue({ "charter-paths.ts": "a" });

    await expect(
      runNoneReplay(context, ROOT, "corekraft/kore", {
        ...OPTIONS,
        bundled: { "charter-paths.ts": "b" },
      }),
    ).rejects.toThrow(/charter-paths\.ts/);
    expect(listMerged).not.toHaveBeenCalled();
    expect(writeNoneReplay).not.toHaveBeenCalled();
  });
});
