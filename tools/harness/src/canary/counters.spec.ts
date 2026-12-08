import { describe, expect, it } from "vitest";
import {
  countCanaryMinutes,
  type CanaryExclusion,
  type CountInput,
} from "./counters.js";

const DAY = "2026-12-06";
const NEXT_DAY = "2026-12-07";
const OK = { ok: true, status: 200 };
const FAILED = { ok: false, status: null, error: "timeout" };

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function minutesOf(day: string): string[] {
  return Array.from(
    { length: 1440 },
    (_, index) => `${day}T${pad(Math.floor(index / 60))}:${pad(index % 60)}Z`,
  );
}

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

function fullDay(day: string): string[] {
  return minutesOf(day).map((minute) => record(minute));
}

function input(overrides: Partial<CountInput> = {}): CountInput {
  return {
    lines: [],
    exclusions: [],
    fromDay: DAY,
    toDay: DAY,
    until: `${NEXT_DAY}T00:00Z`,
    ...overrides,
  };
}

function dayOf(result: ReturnType<typeof countCanaryMinutes>, index = 0) {
  const day = result.days[index];
  if (day === undefined) {
    throw new Error(`no day at index ${index}`);
  }
  return day;
}

const maintenance: CanaryExclusion = {
  start: `${DAY}T10:15Z`,
  end: `${DAY}T10:17Z`,
  reason: "maintenance-window",
  note: "k3s upgrade on kore-vps",
};

describe("countCanaryMinutes: the reasons a minute is down", () => {
  it("counts a minute as down with reason request-failed when a request in its record failed", () => {
    const lines = fullDay(DAY).map((line, index) =>
      index === 0
        ? record(minutesOf(DAY)[0] ?? "", {
            results: { page: FAILED, tileWrite: OK, tileRead: OK, stream: OK },
          })
        : line,
    );
    const day = dayOf(countCanaryMinutes(input({ lines })));
    expect(day.down).toBe(1);
    expect(day.downMinutes).toEqual([
      { minute: `${DAY}T00:00Z`, reason: "request-failed" },
    ]);
  });

  it("counts a minute as down with reason gap when its gap field is true", () => {
    const lines = fullDay(DAY).map((line, index) =>
      index === 5
        ? record(minutesOf(DAY)[5] ?? "", { sequences: [4, 6], gap: true })
        : line,
    );
    const day = dayOf(countCanaryMinutes(input({ lines })));
    expect(day.downMinutes).toEqual([
      { minute: `${DAY}T00:05Z`, reason: "gap" },
    ]);
  });

  it("counts the one minute with no record in a day of 1439 records as down with reason missing", () => {
    const lines = fullDay(DAY).filter((_, index) => index !== 700);
    const day = dayOf(countCanaryMinutes(input({ lines })));
    expect(day.records).toBe(1439);
    expect(day.down).toBe(1);
    expect(day.downMinutes).toEqual([
      { minute: minutesOf(DAY)[700], reason: "missing" },
    ]);
  });
});

describe("countCanaryMinutes: exclusions and up minutes", () => {
  it("counts a minute inside an exclusion as excluded and not down, and lists the exclusion item it used", () => {
    const lines = fullDay(DAY).filter((_, index) => index < 615 || index > 617);
    const day = dayOf(
      countCanaryMinutes(input({ lines, exclusions: [maintenance] })),
    );
    expect(day.excluded).toBe(3);
    expect(day.excludedMinutes).toEqual([
      { minute: `${DAY}T10:15Z`, exclusion: maintenance },
      { minute: `${DAY}T10:16Z`, exclusion: maintenance },
      { minute: `${DAY}T10:17Z`, exclusion: maintenance },
    ]);
    expect(day.downMinutes.map((down) => down.minute)).not.toContain(
      `${DAY}T10:16Z`,
    );
    expect(day.down).toBe(0);
  });

  it("counts a reconnect with no gap as up", () => {
    const lines = fullDay(DAY).map((line, index) =>
      index === 9
        ? record(minutesOf(DAY)[9] ?? "", { sequences: [7], gap: false })
        : line,
    );
    const day = dayOf(countCanaryMinutes(input({ lines })));
    expect(day.up).toBe(1440);
    expect(day.down).toBe(0);
  });

  it("expects only the minutes before until on the day that holds it", () => {
    const until = `${DAY}T10:15Z`;
    const lines = minutesOf(DAY)
      .slice(0, 615)
      .map((minute) => record(minute));
    const day = dayOf(countCanaryMinutes(input({ lines, until, toDay: DAY })));
    expect(day.expected).toBe(615);
    expect(day.up).toBe(615);
    expect(day.down).toBe(0);
  });
});

describe("countCanaryMinutes: absent days and failed requests", () => {
  it("counts a wholly absent day as 1440 down minutes with reason missing", () => {
    const result = countCanaryMinutes(
      input({ fromDay: "2026-12-05", toDay: "2026-12-05" }),
    );
    const day = dayOf(result);
    expect(day.expected).toBe(1440);
    expect(day.records).toBe(0);
    expect(day.down).toBe(1440);
    expect(day.downMinutes).toHaveLength(1440);
    expect(day.downMinutes.every((down) => down.reason === "missing")).toBe(
      true,
    );
  });

  it("gives request-failed, not gap, when a minute has both a failed request and a gap", () => {
    const lines = [
      record(`${DAY}T00:00Z`, {
        results: { page: FAILED, tileWrite: OK, tileRead: OK, stream: OK },
        sequences: [4, 6],
        gap: true,
      }),
    ];
    const day = dayOf(
      countCanaryMinutes(input({ lines, until: `${DAY}T00:01Z` })),
    );
    expect(day.downMinutes).toEqual([
      { minute: `${DAY}T00:00Z`, reason: "request-failed" },
    ]);
  });

  it("does not count a null result, a call that did not run, as a failure", () => {
    const lines = [
      record(`${DAY}T00:00Z`, {
        results: { page: OK, tileWrite: null, tileRead: null, stream: null },
      }),
    ];
    const day = dayOf(
      countCanaryMinutes(input({ lines, until: `${DAY}T00:01Z` })),
    );
    expect(day.up).toBe(1);
    expect(day.down).toBe(0);
  });
});

describe("countCanaryMinutes: unreadable lines and duplicates", () => {
  it("counts a line that is not valid JSON for no minute and lists it as unreadable with its line number", () => {
    const lines = [
      record(`${DAY}T00:00Z`),
      "{not json",
      record(`${DAY}T00:02Z`),
    ];
    const result = countCanaryMinutes(input({ lines, until: `${DAY}T00:03Z` }));
    const day = dayOf(result);
    expect(result.unreadable).toEqual([{ line: 2 }]);
    expect(day.downMinutes).toEqual([
      { minute: `${DAY}T00:01Z`, reason: "missing" },
    ]);
  });

  it("counts a valid JSON line that is not a canary record as unreadable", () => {
    const lines = [record(`${DAY}T00:00Z`), "null", '{"minute":"later"}'];
    const result = countCanaryMinutes(input({ lines, until: `${DAY}T00:01Z` }));
    expect(result.unreadable).toEqual([{ line: 2 }, { line: 3 }]);
    expect(dayOf(result).up).toBe(1);
  });

  it("counts two records for one minute as one minute, lets the first decide, and lists the duplicate", () => {
    const lines = [
      record(`${DAY}T00:00Z`, {
        results: { page: FAILED, tileWrite: OK, tileRead: OK, stream: OK },
      }),
      record(`${DAY}T00:00Z`),
    ];
    const result = countCanaryMinutes(input({ lines, until: `${DAY}T00:01Z` }));
    const day = dayOf(result);
    expect(day.records).toBe(1);
    expect(day.down).toBe(1);
    expect(day.downMinutes).toEqual([
      { minute: `${DAY}T00:00Z`, reason: "request-failed" },
    ]);
    expect(result.duplicates).toEqual([{ minute: `${DAY}T00:00Z`, line: 2 }]);
  });
});

describe("countCanaryMinutes: the day range and the input", () => {
  it("expects no minutes on a day after the day that holds until", () => {
    const result = countCanaryMinutes(
      input({
        fromDay: DAY,
        toDay: NEXT_DAY,
        until: `${DAY}T12:00Z`,
      }),
    );
    expect(dayOf(result, 0).expected).toBe(720);
    expect(dayOf(result, 1).expected).toBe(0);
  });

  it("treats the start and end minutes of an exclusion as inside it, and the minutes beside them as outside", () => {
    const result = countCanaryMinutes(
      input({
        exclusions: [maintenance],
        until: `${DAY}T10:19Z`,
        fromDay: DAY,
        toDay: DAY,
      }),
    );
    const day = dayOf(result);
    const downMinutes = day.downMinutes.map((down) => down.minute);
    expect(day.excludedMinutes.map((item) => item.minute)).toEqual([
      `${DAY}T10:15Z`,
      `${DAY}T10:16Z`,
      `${DAY}T10:17Z`,
    ]);
    expect(downMinutes).toContain(`${DAY}T10:14Z`);
    expect(downMinutes).toContain(`${DAY}T10:18Z`);
    expect(downMinutes).not.toContain(`${DAY}T10:15Z`);
  });

  it("does not change the lines or the exclusions it is given", () => {
    const lines = Object.freeze([
      record(`${DAY}T00:00Z`, { sequences: [4, 6], gap: true }),
      "{not json",
    ]);
    const exclusions = Object.freeze([maintenance]);
    const before = structuredClone({ lines, exclusions });
    countCanaryMinutes(input({ lines, exclusions, until: `${DAY}T00:02Z` }));
    expect({ lines, exclusions }).toEqual(before);
  });

  it("rejects a day range that starts after it ends, and an until that is not a UTC minute", () => {
    expect(() =>
      countCanaryMinutes(input({ fromDay: NEXT_DAY, toDay: DAY })),
    ).toThrow(/fromDay/);
    expect(() =>
      countCanaryMinutes(input({ until: "2026-12-06 10:15" })),
    ).toThrow(/until/);
  });

  it("rejects a day that does not exist in the calendar, naming the day it was given", () => {
    expect(() =>
      countCanaryMinutes(input({ fromDay: "2026-13-01", toDay: "2026-13-01" })),
    ).toThrow(/fromDay.*2026-13-01/);
  });

  it("rejects an until that has the right shape but is not a real minute", () => {
    expect(() =>
      countCanaryMinutes(input({ until: "2026-12-06T25:00Z" })),
    ).toThrow(/until.*2026-12-06T25:00Z/);
  });
});

describe("countCanaryMinutes: exclusion validation", () => {
  it("rejects an exclusion whose end is not a UTC minute, naming the exclusion item and field", () => {
    expect(() =>
      countCanaryMinutes(
        input({ exclusions: [{ ...maintenance, end: "later" }] }),
      ),
    ).toThrow(/exclusions\[0\]\.end.*later/);
  });

  it("rejects an exclusion that starts after it ends, naming the exclusion item", () => {
    expect(() =>
      countCanaryMinutes(
        input({
          exclusions: [
            { ...maintenance, start: `${DAY}T10:17Z`, end: `${DAY}T10:15Z` },
          ],
        }),
      ),
    ).toThrow(/exclusions\[0\]\.start must not be after/);
  });
});
