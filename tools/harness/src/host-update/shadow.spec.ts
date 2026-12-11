import { beforeEach, describe, expect, it, vi } from "vitest";
import { JUDGE_APP } from "./allowlist.js";
import { appendShadowLine, type ShadowLine } from "./shadow-record.js";
import { judgeHost } from "./shadow-judge.js";
import { runShadow, type ShadowInput } from "./shadow.js";
import { readStopSwitch } from "./stop-switch.js";
import type { Runner } from "../runtime/index.js";

vi.mock("./shadow-judge.js", () => ({ judgeHost: vi.fn() }));
vi.mock("./shadow-record.js", () => ({ appendShadowLine: vi.fn() }));
vi.mock("./stop-switch.js", () => ({ readStopSwitch: vi.fn() }));

const APPLIED = "a".repeat(40);
const HEAD = "b".repeat(40);
const INSTALLED = "c".repeat(40);
const NOW = new Date("2026-12-10T10:00:00.000Z");
const RECORDED = '{"recorded":true}';
const JUDGED = {
  applied: APPLIED,
  head: HEAD,
  verdict: "accept" as const,
  reasons: [],
  held: [],
  heldCount: 0,
  apply: [HEAD],
};

function input(overrides: Partial<ShadowInput> = {}): ShadowInput {
  return {
    runner: {} as Runner,
    get: vi.fn(),
    now: () => NOW,
    installed: INSTALLED,
    paths: {
      applied: "/state/applied",
      record: "/state/shadow.jsonl",
      clone: "/state/clone",
    },
    ...overrides,
  };
}

function recordedLine(): ShadowLine {
  const call = vi.mocked(appendShadowLine).mock.calls[0];
  if (call === undefined) {
    throw new Error("the shadow run recorded no line");
  }
  return call[1];
}

describe("the shadow run when the stop switch stops it", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(appendShadowLine).mockResolvedValue(RECORDED);
  });

  it.each(["open", "unreadable"] as const)(
    "records a stopped line and judges nothing when the stop switch is %s",
    async (stopSwitch) => {
      vi.mocked(readStopSwitch).mockResolvedValue(stopSwitch);

      const result = await runShadow(input());

      expect(result).toBe(RECORDED);
      expect(appendShadowLine).toHaveBeenCalledTimes(1);
      expect(recordedLine()).toMatchObject({
        verdict: "stopped",
        stopSwitch,
        applied: null,
        head: null,
        heldCount: 0,
      });
      expect(judgeHost).not.toHaveBeenCalled();
    },
  );
});

describe("the shadow run when the stop switch is clear", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(readStopSwitch).mockResolvedValue("clear");
    vi.mocked(judgeHost).mockResolvedValue(JUDGED);
    vi.mocked(appendShadowLine).mockResolvedValue(RECORDED);
  });

  it("judges the host with the paths, the judge app and the commit source of the input", async () => {
    const shadow = input();

    await runShadow(shadow);

    expect(judgeHost).toHaveBeenCalledWith({
      runner: shadow.runner,
      source: { get: shadow.get, repo: "corekraft/kore" },
      judge: JUDGE_APP,
      paths: { applied: "/state/applied", clone: "/state/clone" },
    });
  });

  it("records the line the judgment gives, with the time, installed and stop switch", async () => {
    await runShadow(input());

    expect(appendShadowLine).toHaveBeenCalledTimes(1);
    expect(appendShadowLine).toHaveBeenCalledWith(
      "/state/shadow.jsonl",
      expect.objectContaining({
        time: NOW.toISOString(),
        installed: INSTALLED,
        stopSwitch: "clear",
        ...JUDGED,
      }),
    );
  });
});
