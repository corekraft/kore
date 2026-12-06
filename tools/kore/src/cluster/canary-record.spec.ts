import { expect, test } from "vitest";
import {
  buildCanaryRecord,
  canaryRecordErrors,
  serializeCanaryRecord,
  type CanaryRecord,
} from "./canary-record.js";

const MINUTE = "2026-12-06T10:15Z";
const DIGEST = `sha256:${"a".repeat(64)}`;
const POD = "undercurrent-web-7d9f4b6c5-x2k8p";
const OK = { ok: true, status: 200 } as const;

const VALID: CanaryRecord = {
  minute: MINUTE,
  results: { page: OK, tileWrite: OK, tileRead: OK, stream: OK },
  sequences: [4, 5],
  gap: false,
  digest: DIGEST,
  pod: POD,
};

test("a failed page call still builds a full record, with results.page marked not ok", () => {
  const record = buildCanaryRecord({
    minute: MINUTE,
    results: {
      page: { ok: false, status: null, error: "timeout" },
      tileWrite: OK,
      tileRead: OK,
      stream: OK,
    },
    sequences: [],
    digest: null,
    pod: null,
  });
  expect(record).toEqual({
    minute: MINUTE,
    results: {
      page: { ok: false, status: null, error: "timeout" },
      tileWrite: OK,
      tileRead: OK,
      stream: OK,
    },
    sequences: [],
    gap: false,
    digest: null,
    pod: null,
  });
});

test("sequence numbers 4 and 6 mark the minute as having a gap", () => {
  const record = buildCanaryRecord({ ...VALID, sequences: [4, 6] });
  expect(record.gap).toBe(true);
});

test("sequence numbers 4 and 5 leave the minute without a gap", () => {
  const record = buildCanaryRecord({ ...VALID, sequences: [4, 5] });
  expect(record.gap).toBe(false);
});

test("an empty sequence list leaves the minute without a gap", () => {
  const record = buildCanaryRecord({ ...VALID, sequences: [] });
  expect(record.gap).toBe(false);
});

test("a record with a failed page result is valid and passes with no error", () => {
  const failed: CanaryRecord = {
    ...VALID,
    results: {
      ...VALID.results,
      page: { ok: false, status: null, error: "timeout" },
    },
    sequences: [],
    digest: null,
    pod: null,
  };
  expect(canaryRecordErrors(failed)).toEqual([]);
});

test("a valid record passes the validator with no error", () => {
  expect(canaryRecordErrors(VALID)).toEqual([]);
});

test("a record without results.page gives one error that names results.page", () => {
  const copy = structuredClone(VALID) as unknown as {
    results: Record<string, unknown>;
  };
  delete copy.results.page;
  expect(canaryRecordErrors(copy)).toEqual([
    expect.stringContaining("results.page"),
  ]);
});

test("the serializer writes one JSON line that reads back as the same record", () => {
  const record: CanaryRecord = {
    ...VALID,
    sequences: [4, 6],
    gap: true,
    results: {
      ...VALID.results,
      stream: { ok: false, status: null, error: "timeout" },
    },
  };
  const line = serializeCanaryRecord(record);
  expect(line).not.toContain("\n");
  expect(JSON.parse(line)).toEqual(record);
});
