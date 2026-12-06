import { readFileSync } from "node:fs";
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
const SCHEMA = new URL(
  "../../../../infra/catalog/schemas/canary-record.schema.json",
  import.meta.url,
);
const RECORD_FIELDS = [
  "minute",
  "results",
  "sequences",
  "gap",
  "digest",
  "pod",
];
const CALLS = ["page", "tileWrite", "tileRead", "stream"];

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

test("the required fields in the schema file are exactly the fields the validator checks", () => {
  const schema = JSON.parse(readFileSync(SCHEMA, "utf8")) as {
    required: string[];
    properties: { results: { required: string[] } };
  };
  expect([...schema.required].sort()).toEqual([...RECORD_FIELDS].sort());
  expect([...schema.properties.results.required].sort()).toEqual(
    [...CALLS].sort(),
  );
  for (const field of RECORD_FIELDS) {
    const copy = structuredClone(VALID) as unknown as Record<string, unknown>;
    delete copy[field];
    expect(canaryRecordErrors(copy)).toEqual([expect.stringContaining(field)]);
  }
  for (const call of CALLS) {
    const copy = structuredClone(VALID) as unknown as {
      results: Record<string, unknown>;
    };
    delete copy.results[call];
    expect(canaryRecordErrors(copy)).toEqual([
      expect.stringContaining(`results.${call}`),
    ]);
  }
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
