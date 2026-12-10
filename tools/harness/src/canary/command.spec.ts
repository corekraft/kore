import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import {
  countCanaryMinutes,
  type CanaryCounters,
  type CanaryExclusion,
} from "./counters.js";
import { canaryReport, type ReportPorts } from "./command.js";
import { readDayFiles } from "./reader.js";

vi.mock("./counters.js", () => ({ countCanaryMinutes: vi.fn() }));
vi.mock("./reader.js", () => ({ readDayFiles: vi.fn() }));

const NOW = new Date("2026-01-02T03:04:05.000Z");
const RUNNER = { run: vi.fn() } as unknown as Runner;

const USED: CanaryExclusion = {
  start: "2026-12-06T10:15Z",
  end: "2026-12-06T11:15Z",
  reason: "maintenance-window",
  note: "Planned node upgrade.",
};

const UNUSED: CanaryExclusion = {
  start: "2026-12-30T10:15Z",
  end: "2026-12-30T11:15Z",
  reason: "documented-outage",
  note: "Outside the range.",
};

let exclusions: Mock<() => Promise<CanaryExclusion[]>>;
let ports: ReportPorts;

const COUNTERS: CanaryCounters = {
  days: [
    {
      day: "2026-12-06",
      expected: 1440,
      records: 1439,
      up: 1438,
      down: 1,
      excluded: 0,
      downMinutes: [{ minute: "2026-12-06T10:15Z", reason: "missing" }],
      excludedMinutes: [],
    },
  ],
  unreadable: [{ line: 3 }],
  duplicates: [{ minute: "2026-12-06T00:00Z", line: 9 }],
};

async function refusalOf(request: Parameters<typeof canaryReport>[0]) {
  try {
    await canaryReport(request, ports);
  } catch (error) {
    return error;
  }
  throw new Error("expected the request to be refused");
}

beforeEach(() => {
  vi.clearAllMocks();
  exclusions = vi.fn<() => Promise<CanaryExclusion[]>>().mockResolvedValue([]);
  ports = { runner: RUNNER, now: NOW, exclusions };
  vi.mocked(countCanaryMinutes).mockReturnValue(COUNTERS);
  vi.mocked(readDayFiles).mockResolvedValue([
    { day: "2026-12-06", lines: ["line a", "line b"] },
  ]);
});

describe("canaryReport: refusals of the flags", () => {
  it("refuses a request with no kubectl context, names the flag, and never falls back to the current context", async () => {
    const error = await refusalOf({ from: "2026-12-06" });
    expect(error).toBeInstanceOf(CommandError);
    expect((error as Error).message).toBe(
      "The canary report needs a kubectl context name. Pass --context <name>, the context this environment is configured with. The current context is never used.",
    );
    expect(readDayFiles).not.toHaveBeenCalled();
    expect(countCanaryMinutes).not.toHaveBeenCalled();
  });

  it("refuses a blank kubectl context the same way", async () => {
    const error = await refusalOf({ context: "   ", from: "2026-12-06" });
    expect((error as Error).message).toContain("Pass --context <name>");
    expect(readDayFiles).not.toHaveBeenCalled();
  });

  it("refuses a request with no --from, and names the form yyyy-mm-dd", async () => {
    const error = await refusalOf({ context: "kore-vps" });
    expect((error as Error).message).toBe(
      "The canary report needs a first day. Pass --from <yyyy-mm-dd>, such as --from 2026-12-06.",
    );
    expect(readDayFiles).not.toHaveBeenCalled();
  });
});

describe("canaryReport: refusals of the days", () => {
  it.each(["06-12-2026", "2026-12-6", "2026-02-30"])(
    "refuses --from %s, which is not a real day, and names the form yyyy-mm-dd",
    async (from) => {
      const error = await refusalOf({ context: "kore-vps", from });
      expect((error as Error).message).toBe(
        `--from must be a day in the form yyyy-mm-dd, such as 2026-12-06, got ${from}. Pass --from <yyyy-mm-dd>.`,
      );
      expect(readDayFiles).not.toHaveBeenCalled();
    },
  );

  it("refuses --to that is not a real day, and names the form yyyy-mm-dd", async () => {
    const error = await refusalOf({
      context: "kore-vps",
      from: "2026-12-06",
      to: "12/07/2026",
    });
    expect((error as Error).message).toBe(
      "--to must be a day in the form yyyy-mm-dd, such as 2026-12-06, got 12/07/2026. Pass --to <yyyy-mm-dd>.",
    );
    expect(readDayFiles).not.toHaveBeenCalled();
  });

  it("refuses a --to before --from, and names both days", async () => {
    const error = await refusalOf({
      context: "kore-vps",
      from: "2026-12-06",
      to: "2026-12-05",
    });
    expect((error as Error).message).toBe(
      "--to must not be before --from, got --to 2026-12-05 and --from 2026-12-06. Pass a --to on or after 2026-12-06, or leave out --to for the single day --from.",
    );
    expect(readDayFiles).not.toHaveBeenCalled();
    expect(countCanaryMinutes).not.toHaveBeenCalled();
  });
});

describe("canaryReport: the read of the range", () => {
  it("reads the range from the named context's log reader in the canary-prober namespace", async () => {
    await canaryReport(
      { context: "kore-vps", from: "2026-12-06", to: "2026-12-07" },
      ports,
    );
    expect(readDayFiles).toHaveBeenCalledWith(RUNNER, {
      context: "kore-vps",
      namespace: "canary-prober",
      fromDay: "2026-12-06",
      toDay: "2026-12-07",
    });
  });

  it("reads the single day --from when --to is left out", async () => {
    await canaryReport({ context: "kore-vps", from: "2026-12-06" }, ports);
    expect(readDayFiles).toHaveBeenCalledWith(
      RUNNER,
      expect.objectContaining({ fromDay: "2026-12-06", toDay: "2026-12-06" }),
    );
  });

  it("passes a failed read's error through unchanged, and counts nothing", async () => {
    const failure = new Error(
      "kubectl failed with exit code 1 listing /var/lib/canary/logs.",
    );
    vi.mocked(readDayFiles).mockRejectedValue(failure);
    const error = await refusalOf({ context: "kore-vps", from: "2026-12-06" });
    expect(error).toBe(failure);
    expect(error).not.toBeInstanceOf(CommandError);
    expect(countCanaryMinutes).not.toHaveBeenCalled();
  });
});

describe("canaryReport: the count", () => {
  it("counts the lines of every day, with no exclusions, up to the current UTC minute", async () => {
    vi.mocked(readDayFiles).mockResolvedValue([
      { day: "2026-12-06", lines: ["a", "b"] },
      { day: "2026-12-07", lines: ["c"] },
    ]);
    await canaryReport(
      { context: "kore-vps", from: "2026-12-06", to: "2026-12-07" },
      ports,
    );
    expect(countCanaryMinutes).toHaveBeenCalledWith({
      lines: ["a", "b", "c"],
      exclusions: [],
      fromDay: "2026-12-06",
      toDay: "2026-12-07",
      until: "2026-01-02T03:04Z",
    });
  });
});

describe("canaryReport: the declared exclusions", () => {
  it("passes the declared exclusions to the counters", async () => {
    exclusions.mockResolvedValue([USED]);
    await canaryReport({ context: "kore-vps", from: "2026-12-06" }, ports);
    expect(countCanaryMinutes).toHaveBeenCalledWith(
      expect.objectContaining({ exclusions: [USED] }),
    );
  });

  it("lists in the report each declared item that the counters used, and no other", async () => {
    exclusions.mockResolvedValue([USED, UNUSED]);
    vi.mocked(countCanaryMinutes).mockReturnValue({
      ...COUNTERS,
      days: [
        {
          ...COUNTERS.days[0]!,
          excluded: 1,
          excludedMinutes: [{ minute: "2026-12-06T10:15Z", exclusion: USED }],
        },
      ],
    });
    const report = await canaryReport(
      { context: "kore-vps", from: "2026-12-06" },
      ports,
    );
    expect(report.exclusions).toEqual([USED]);
  });

  it("refuses an exclusions file that cannot be loaded before it reads any log", async () => {
    const failure = new Error(
      "infra/catalog/canary-exclusions.json is not valid JSON.",
    );
    exclusions.mockRejectedValue(failure);
    const error = await refusalOf({ context: "kore-vps", from: "2026-12-06" });
    expect(error).toBe(failure);
    expect(readDayFiles).not.toHaveBeenCalled();
    expect(countCanaryMinutes).not.toHaveBeenCalled();
  });
});

describe("canaryReport: the report", () => {
  it("returns the context, the range, one entry for each day with its counters, and an empty exclusion list", async () => {
    const report = await canaryReport(
      { context: "kore-vps", from: "2026-12-06" },
      ports,
    );
    expect(report).toEqual({
      context: "kore-vps",
      from: "2026-12-06",
      to: "2026-12-06",
      days: COUNTERS.days,
      exclusions: [],
      unreadable: [{ line: 3 }],
      duplicates: [{ minute: "2026-12-06T00:00Z", line: 9 }],
    });
  });

  it("returns one entry for each day of a two-day range, in order", async () => {
    vi.mocked(countCanaryMinutes).mockReturnValue({
      days: [COUNTERS.days[0]!, { ...COUNTERS.days[0]!, day: "2026-12-07" }],
      unreadable: [],
      duplicates: [],
    });
    const report = await canaryReport(
      { context: "kore-vps", from: "2026-12-06", to: "2026-12-07" },
      ports,
    );
    expect(report.days.map((day) => day.day)).toEqual([
      "2026-12-06",
      "2026-12-07",
    ]);
  });
});
