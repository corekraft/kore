import { describe, expect, it } from "vitest";
import { classifyUptime, type UptimeResult } from "./uptime.js";

const NOW = "2026-12-17T10:00Z";
const ENV = "kore-nonprod";
const OK = { ok: true, status: 200 };
const FAILED = { ok: false, status: null, error: "request timed out" };

function record(
  minute: string,
  overrides: Record<string, unknown> = {},
): string {
  return JSON.stringify({
    minute,
    results: { page: OK, tileWrite: OK, tileRead: OK, stream: OK },
    sequences: [],
    gap: false,
    digest: null,
    pod: null,
    ...overrides,
  });
}

function failedPage(minute: string): string {
  return record(minute, {
    results: { page: FAILED, tileWrite: OK, tileRead: OK, stream: OK },
  });
}

function classifyOne(lines: string[], now: string = NOW): UptimeResult {
  const result = classifyUptime({
    now,
    environments: [ENV],
    logs: { [ENV]: lines },
  });
  return result[ENV] as UptimeResult;
}

describe("uptime state of the latest record", () => {
  it("gives up when the latest record is fresh and every call succeeded", () => {
    expect(
      classifyOne([
        record("2026-12-17T09:58Z"),
        record("2026-12-17T09:59Z"),
        record("2026-12-17T10:00Z"),
      ]),
    ).toMatchObject({
      state: "up",
      lastRecord: "2026-12-17T10:00Z",
      recoveredAt: null,
    });
  });

  it("gives down when the latest record has a failed call", () => {
    expect(
      classifyOne([
        record("2026-12-17T09:59Z"),
        failedPage("2026-12-17T10:00Z"),
      ]),
    ).toMatchObject({
      state: "down",
      lastRecord: "2026-12-17T10:00Z",
      recoveredAt: null,
    });
  });

  it("gives down when the latest record has a gap", () => {
    expect(
      classifyOne([
        record("2026-12-17T09:59Z"),
        record("2026-12-17T10:00Z", { gap: true }),
      ]),
    ).toMatchObject({
      state: "down",
      lastRecord: "2026-12-17T10:00Z",
      recoveredAt: null,
    });
  });

  it("treats a call that was not made as not failed", () => {
    expect(
      classifyOne([
        record("2026-12-17T10:00Z", {
          results: { page: null, tileWrite: OK, tileRead: OK, stream: OK },
        }),
      ]).state,
    ).toBe("up");
  });
});

describe("uptime state when records are missing or stale", () => {
  it("gives unknown with the last record time when the latest record is older than 3 minutes", () => {
    expect(classifyOne([record("2026-12-17T09:56Z")])).toMatchObject({
      state: "unknown",
      lastRecord: "2026-12-17T09:56Z",
      recoveredAt: null,
    });
  });

  it("gives unknown, not down, when a stale record failed", () => {
    expect(classifyOne([failedPage("2026-12-17T09:56Z")]).state).toBe(
      "unknown",
    );
  });

  it("gives unknown with no last record time when no line is readable", () => {
    expect(classifyOne(["not json", "{"])).toMatchObject({
      state: "unknown",
      lastRecord: null,
      recoveredAt: null,
    });
  });

  it("gives not-measured when the environment has no log entry", () => {
    expect(
      classifyUptime({
        now: NOW,
        environments: [ENV],
        logs: {},
      })[ENV],
    ).toMatchObject({
      state: "not-measured",
      lastRecord: null,
      recoveredAt: null,
    });
  });

  it("does not treat a missing minute as a failure", () => {
    expect(
      classifyOne([record("2026-12-17T09:58Z"), record("2026-12-17T10:00Z")]),
    ).toMatchObject({
      state: "up",
      lastRecord: "2026-12-17T10:00Z",
      recoveredAt: null,
    });
  });

  it("skips lines that are not readable records", () => {
    expect(classifyOne(["not json", record("2026-12-17T10:00Z")]).state).toBe(
      "up",
    );
  });
});

describe("recovery within one hour", () => {
  it("gives up with the recovery time when a failure is within the hour before a good latest record", () => {
    expect(
      classifyOne([
        failedPage("2026-12-17T09:40Z"),
        record("2026-12-17T09:41Z"),
        record("2026-12-17T10:00Z"),
      ]),
    ).toMatchObject({
      state: "up",
      lastRecord: "2026-12-17T10:00Z",
      recoveredAt: "2026-12-17T09:41Z",
    });
  });

  it("treats a gap before a good latest record as a failure to recover from", () => {
    expect(
      classifyOne([
        record("2026-12-17T09:40Z", { gap: true }),
        record("2026-12-17T09:41Z"),
        record("2026-12-17T10:00Z"),
      ]).recoveredAt,
    ).toBe("2026-12-17T09:41Z");
  });

  it("ignores a failure older than one hour before the latest record", () => {
    expect(
      classifyOne([
        failedPage("2026-12-17T08:30Z"),
        record("2026-12-17T08:31Z"),
        record("2026-12-17T10:00Z"),
      ]),
    ).toMatchObject({
      state: "up",
      lastRecord: "2026-12-17T10:00Z",
      recoveredAt: null,
    });
  });
});

describe("classifyUptime across environments", () => {
  it("classifies each environment on its own", () => {
    expect(
      classifyUptime({
        now: NOW,
        environments: ["kore-nonprod", "kore-prod"],
        logs: {
          "kore-nonprod": [record("2026-12-17T10:00Z")],
          "kore-prod": [failedPage("2026-12-17T10:00Z")],
        },
      }),
    ).toMatchObject({
      "kore-nonprod": {
        state: "up",
        lastRecord: "2026-12-17T10:00Z",
        recoveredAt: null,
      },
      "kore-prod": {
        state: "down",
        lastRecord: "2026-12-17T10:00Z",
        recoveredAt: null,
      },
    });
  });

  it("refuses a now that is not a UTC minute, and names the expected form", () => {
    expect(() =>
      classifyUptime({ now: "17 Dec 2026 10:00", environments: [], logs: {} }),
    ).toThrow(
      "now must be a real UTC minute such as 2026-12-17T10:00Z, got 17 Dec 2026 10:00",
    );
  });
});

describe("the 14-day strip and the worst day", () => {
  function dayEntry(strip: UptimeResult["strip"], date: string) {
    return strip.find((day) => day.date === date);
  }

  it("gives 14 strip days, oldest first, ending on the day of now", () => {
    const strip = classifyOne([record(NOW)]).strip;
    expect(strip).toHaveLength(14);
    expect(strip[0]?.date).toBe("2026-12-04");
    expect(strip.at(-1)?.date).toBe("2026-12-17");
  });

  it("counts a day's up minutes and down minutes from its records", () => {
    const strip = classifyOne([
      record("2026-12-16T00:00Z"),
      record("2026-12-16T00:01Z"),
      failedPage("2026-12-16T00:02Z"),
    ]).strip;
    expect(dayEntry(strip, "2026-12-16")).toEqual({
      date: "2026-12-16",
      upMinutes: 2,
      downMinutes: 1,
    });
  });

  it("counts a gap record as a down minute", () => {
    const strip = classifyOne([
      record("2026-12-16T00:00Z"),
      record("2026-12-16T00:01Z", { gap: true }),
    ]).strip;
    expect(dayEntry(strip, "2026-12-16")).toEqual({
      date: "2026-12-16",
      upMinutes: 1,
      downMinutes: 1,
    });
  });

  it("marks a day with no records as not measured, with null minutes", () => {
    const strip = classifyOne([record("2026-12-16T00:00Z")]).strip;
    expect(dayEntry(strip, "2026-12-15")).toEqual({
      date: "2026-12-15",
      upMinutes: null,
      downMinutes: null,
    });
  });
});

describe("the worst day of the strip", () => {
  it("names the day with the most down minutes as the worst day", () => {
    const result = classifyOne([
      failedPage("2026-12-10T00:00Z"),
      failedPage("2026-12-10T00:01Z"),
      failedPage("2026-12-12T00:00Z"),
      failedPage("2026-12-12T00:01Z"),
      failedPage("2026-12-12T00:02Z"),
    ]);
    expect(result.worstDay).toEqual({ date: "2026-12-12", downMinutes: 3 });
  });

  it("names the earlier day as the worst day when two days tie", () => {
    const result = classifyOne([
      failedPage("2026-12-10T00:00Z"),
      failedPage("2026-12-12T00:00Z"),
    ]);
    expect(result.worstDay).toEqual({ date: "2026-12-10", downMinutes: 1 });
  });

  it("gives no worst day when no strip day has a down minute", () => {
    expect(classifyOne([record("2026-12-16T00:00Z")]).worstDay).toBeNull();
  });

  it("leaves out a record older than the 14 days", () => {
    const result = classifyOne([failedPage("2026-12-02T10:00Z"), record(NOW)]);
    expect(result.strip).toHaveLength(14);
    expect(result.worstDay).toBeNull();
  });

  it("gives 14 not-measured days and no worst day when the environment has no log", () => {
    const result = classifyUptime({
      now: NOW,
      environments: [ENV],
      logs: {},
    })[ENV] as UptimeResult;
    expect(result.strip).toHaveLength(14);
    expect(result.strip.every((day) => day.upMinutes === null)).toBe(true);
    expect(result.worstDay).toBeNull();
  });
});
