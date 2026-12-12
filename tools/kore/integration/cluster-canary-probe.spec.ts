import { expect, test } from "vitest";
import {
  canaryRecordErrors,
  runCanaryProbe,
  type CanaryProbeFetch,
} from "../src/cluster/index.js";

const clock = { now: () => new Date("2026-12-06T10:15:42.123Z") };

const probeWith = (fetch: CanaryProbeFetch) =>
  runCanaryProbe({
    baseUrl: "https://service.kore.internal/",
    fetch,
    clock,
    timeoutMs: 10_000,
  });

test("a probe that answers 200 builds a record the canary record validator accepts", async () => {
  const record = await probeWith(async () => ({
    status: 200,
    headers: new Headers(),
    text: async () => "",
  }));
  expect(canaryRecordErrors(record)).toEqual([]);
  expect(record.results.page).toEqual({ ok: true, status: 200 });
});

test("a probe that answers 500 builds a record the canary record validator accepts", async () => {
  const record = await probeWith(async () => ({
    status: 500,
    headers: new Headers(),
    text: async () => "",
  }));
  expect(canaryRecordErrors(record)).toEqual([]);
  expect(record.results.page).toEqual({
    ok: false,
    status: null,
    error: "HTTP 500",
  });
});

test("a probe whose connection is refused builds a record the canary record validator accepts", async () => {
  const record = await probeWith(async () => {
    throw new TypeError("fetch failed", {
      cause: new Error("connect ECONNREFUSED 10.0.0.7:443"),
    });
  });
  expect(canaryRecordErrors(record)).toEqual([]);
  expect(record.results.page).toEqual({
    ok: false,
    status: null,
    error: "fetch failed: connect ECONNREFUSED 10.0.0.7:443",
  });
});
