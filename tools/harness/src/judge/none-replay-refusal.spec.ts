import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { listMerged, replayRecord, writeNoneReplay } from "./none-replay.js";
import { matchesNone } from "./none-replay-match.js";
import { runNoneReplay } from "./none-replay-run.js";
import { checkedRule } from "./rule-bundle.js";

vi.mock("./none-replay-match.js", () => ({ matchesNone: vi.fn() }));
vi.mock("./rule-bundle.js", () => ({ checkedRule: vi.fn() }));
vi.mock("./none-replay.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./none-replay.js")>()),
  listMerged: vi.fn(),
  replayRecord: vi.fn(),
  writeNoneReplay: vi.fn(),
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
  vi.mocked(checkedRule).mockResolvedValue("rule-1");
  vi.mocked(matchesNone).mockResolvedValue(true);
});

describe("runNoneReplay: a closed issue that cannot be read stops the replay", () => {
  it("throws the cause and records nothing when a match's closed issue cannot be read", async () => {
    vi.mocked(matchesNone).mockRejectedValue(
      new Error(
        "pull request #7: closed issue corekraft/kore#3650 could not be read: gh could not reach the issue. Check `gh auth status`, then rerun the replay.",
      ),
    );
    vi.mocked(replayRecord).mockImplementation(async ({ matchOf }) => {
      await matchOf(7);
      throw new Error("replayRecord should not finish");
    });

    await expect(
      runNoneReplay(context, ROOT, "corekraft/kore", OPTIONS),
    ).rejects.toThrow(/gh could not reach the issue/);
    expect(writeNoneReplay).not.toHaveBeenCalled();
  });
});

describe("runNoneReplay: the replay refuses sources that differ from the built bundle", () => {
  it("refuses before it reads GitHub, and records nothing", async () => {
    vi.mocked(checkedRule).mockRejectedValue(
      new Error(
        "The none rule sources differ from the built bundle: charter-paths.ts.",
      ),
    );

    await expect(
      runNoneReplay(context, ROOT, "corekraft/kore", {
        ...OPTIONS,
        bundled: { "charter-paths.ts": "b" },
      }),
    ).rejects.toThrow(/charter-paths\.ts/);
    expect(listMerged).not.toHaveBeenCalled();
    expect(matchesNone).not.toHaveBeenCalled();
    expect(writeNoneReplay).not.toHaveBeenCalled();
  });
});
