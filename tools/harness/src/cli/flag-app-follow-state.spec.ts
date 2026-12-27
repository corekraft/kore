import { describe, expect, it, vi } from "vitest";
import type { SeriesInput } from "../flag/index.js";
import type { FlagAppOutcome, Refusal } from "./flag-app-client.js";
import {
  ageSecondsOf,
  flagListOf,
  noticesOf,
  readFlagState,
  seriesItemOf,
  stageNameOf,
} from "./flag-app-follow-state.js";

const CHECK =
  "Check the answer of the flag service, then run the command again.";
const NOTICE = { flag: "new-cart", stage: 2, record_id: 9, opened_at: "t" };
const STATE = {
  flag: "new-cart",
  stage: 2,
  revision: 5,
  clock_starts_at: "2026-12-01T00:00:00.000Z",
};
const REFUSAL: Refusal = {
  status: 409,
  code: "CONFLICT",
  message: "no",
  retry: false,
  detail: {},
};

function flagProblem(field: string) {
  return `The flag service answered flag new-cart with a "${field}" that is not as expected, so nothing is followed. ${CHECK}`;
}

function noticeProblem(field: string) {
  return `The flag service answered a return notice whose "${field}" is not as expected, so nothing is followed. ${CHECK}`;
}

function clientOf(outcome: FlagAppOutcome) {
  return { read: vi.fn(async () => outcome) };
}

function ok(body: unknown): FlagAppOutcome {
  return { ok: true, body };
}

describe("stageNameOf", () => {
  it("names the stages 1 to 3", () => {
    expect([1, 2, 3].map(stageNameOf)).toEqual([
      "named-user",
      "named-group",
      "percentage",
    ]);
  });

  it("gives no name for off, stage 4 and above", () => {
    expect([0, 4, 5].map(stageNameOf)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe("seriesItemOf", () => {
  const series: SeriesInput[] = [
    { flag: "new-cart", stage: 1, result: "failed" },
    { flag: "new-cart", stage: 2, result: "passed" },
  ];

  it("gives the item whose flag and stage both match", () => {
    expect(seriesItemOf("new-cart", 2, series)).toEqual(series[1]);
  });

  it("counts an item of another stage as absent", () => {
    expect(seriesItemOf("new-cart", 3, series)).toEqual({
      flag: "new-cart",
      stage: 3,
      result: "absent",
    });
  });

  it("counts no item as absent", () => {
    expect(seriesItemOf("other", 1, series).result).toBe("absent");
  });
});

describe("flagListOf", () => {
  it("lists each flag once, in order of first appearance", () => {
    const series: SeriesInput[] = [
      { flag: "b", stage: 1, result: "passed" },
      { flag: "a", stage: 1, result: "passed" },
      { flag: "b", stage: 2, result: "passed" },
    ];
    const notices = [
      { ...NOTICE, flag: "c" },
      { ...NOTICE, flag: "a" },
    ];
    expect(flagListOf(series, notices)).toEqual(["b", "a", "c"]);
  });

  it("keeps a flag only the series has and a flag only a notice has", () => {
    const series: SeriesInput[] = [{ flag: "s", stage: 1, result: "failed" }];
    expect(flagListOf(series, [])).toEqual(["s"]);
    expect(flagListOf([], [NOTICE])).toEqual(["new-cart"]);
  });
});

describe("ageSecondsOf", () => {
  const now = new Date("2026-12-19T00:00:00.000Z");

  it("gives 604800 for a clock start 7 days before now", () => {
    expect(ageSecondsOf(now, "2026-12-12T00:00:00.000Z")).toBe(604800);
  });

  it("rounds down to whole seconds", () => {
    expect(ageSecondsOf(now, "2026-12-18T23:59:58.500Z")).toBe(1);
  });

  it("gives undefined for null and for a text that is no time", () => {
    expect(ageSecondsOf(now, null)).toBeUndefined();
    expect(ageSecondsOf(now, "soon")).toBeUndefined();
  });
});

describe("readFlagState", () => {
  it("calls read once with the app and the flag and returns the state", async () => {
    const client = clientOf(ok(STATE));
    expect(await readFlagState(client, "checkout", "new-cart")).toEqual({
      state: STATE,
    });
    expect(client.read).toHaveBeenCalledTimes(1);
    expect(client.read).toHaveBeenCalledWith("checkout", "new-cart");
  });

  it("accepts a null clock_starts_at", async () => {
    const state = { ...STATE, clock_starts_at: null };
    const outcome = await readFlagState(
      clientOf(ok(state)),
      "checkout",
      "new-cart",
    );
    expect(outcome).toEqual({ state });
  });

  it("passes a refusal on without a change", async () => {
    const outcome = await readFlagState(
      clientOf({ ok: false, refusal: REFUSAL }),
      "checkout",
      "new-cart",
    );
    expect(outcome).toEqual({ refusal: REFUSAL });
  });

  it.each([
    ["stage", { ...STATE, stage: "2" }],
    ["revision", { ...STATE, revision: 1.5 }],
    ["clock_starts_at", { ...STATE, clock_starts_at: 7 }],
  ])(
    "returns the problem text for a %s that is not as expected",
    async (field, body) => {
      const outcome = await readFlagState(
        clientOf(ok(body)),
        "checkout",
        "new-cart",
      );
      expect(outcome).toEqual({ problem: flagProblem(field) });
    },
  );
});

describe("noticesOf", () => {
  it("returns the notices in order of the answer", () => {
    const second = { ...NOTICE, flag: "other", record_id: 10 };
    expect(noticesOf({ app: "checkout", notices: [NOTICE, second] })).toEqual({
      notices: [NOTICE, second],
    });
  });

  it("returns an empty list for an empty answer", () => {
    expect(noticesOf({ app: "checkout", notices: [] })).toEqual({
      notices: [],
    });
  });

  it("returns the problem text for an answer with no notices list", () => {
    expect(noticesOf({ app: "checkout" })).toEqual({
      problem: `The flag service answered without a notices list, so nothing is followed. ${CHECK}`,
    });
  });

  it.each([
    ["flag", { ...NOTICE, flag: 3 }],
    ["stage", { ...NOTICE, stage: -1 }],
    ["record_id", { ...NOTICE, record_id: "9" }],
    ["opened_at", { ...NOTICE, opened_at: null }],
  ])(
    "returns the problem text for a notice with a wrong %s",
    (field, notice) => {
      expect(noticesOf({ notices: [notice] })).toEqual({
        problem: noticeProblem(field),
      });
    },
  );
});
