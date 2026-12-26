import { describe, expect, it, vi } from "vitest";
import { lanePublishOf, type LanePublishInput } from "./lane-post.js";
import { checkedLaneRecordOf } from "./lane-publish.js";

vi.mock("./lane-publish.js", () => ({ checkedLaneRecordOf: vi.fn() }));

const NOW = "2026-03-04T10:00:00.000Z";
const NOTICE = "The title of one pull request is not shown.\n";

describe("a refused lane post whose record holds a title back", () => {
  it.each([
    [
      "as stale",
      { lastActivityAt: "2026-03-04T09:30:00.000Z" },
      /30 minutes old or older/,
    ],
    [
      "for its size",
      { lastActivityAt: NOW, pad: "x".repeat(6144) },
      /at most 6144 bytes/,
    ],
  ])("still names the title when refused %s", async (_kind, record, cause) => {
    vi.mocked(checkedLaneRecordOf).mockResolvedValue({
      ok: true,
      record: record as never,
      notices: [NOTICE],
    });
    const run = vi.fn();
    const input = {
      clock: { now: () => new Date(NOW) },
      runner: { run },
      staleMs: 1_800_000,
      dryRun: false,
    } as unknown as LanePublishInput;

    expect(await lanePublishOf(input)).toEqual({
      ok: false,
      stderr: [NOTICE, expect.stringMatching(cause)],
    });
    expect(run).not.toHaveBeenCalled();
  });
});
