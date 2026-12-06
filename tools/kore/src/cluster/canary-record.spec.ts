import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import {
  buildCanaryRecord,
  canaryRecordErrors,
  serializeCanaryRecord,
  type CanaryCallResults,
} from "./canary-record.js";

const MINUTE = "2026-12-06T10:15Z";
const DIGEST = `sha256:${"a".repeat(64)}`;
const POD = "undercurrent-web-7d9f4b6c5-x2k8p";
const OK = { ok: true, status: 200 } as const;
const RESULTS: CanaryCallResults = {
  page: OK,
  tileWrite: OK,
  tileRead: OK,
  stream: OK,
};
const FIELDS = ["minute", "results", "sequences", "gap", "digest", "pod"];
const CALLS = ["page", "tileWrite", "tileRead", "stream"];

function observed(sequences: number[], results = RESULTS) {
  return { minute: MINUTE, results, sequences, digest: DIGEST, pod: POD };
}

test("a failed page call still builds a full record, with results.page marked not ok", () => {
  const record = buildCanaryRecord({
    minute: MINUTE,
    results: {
      ...RESULTS,
      page: { ok: false, status: null, error: "timeout" },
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
  expect(canaryRecordErrors(record)).toEqual([]);
});

test("sequence numbers 4 and 6 mark the minute as having a gap", () => {
  expect(buildCanaryRecord(observed([4, 6])).gap).toBe(true);
});

test("sequence numbers 4 and 5 leave the minute without a gap", () => {
  expect(buildCanaryRecord(observed([4, 5])).gap).toBe(false);
});

test("an empty sequence list leaves the minute without a gap", () => {
  expect(buildCanaryRecord(observed([])).gap).toBe(false);
});

test("a record without results.page gives one error that names results.page", () => {
  const copy = structuredClone(buildCanaryRecord(observed([4, 5])));
  delete (copy.results as Partial<CanaryCallResults>).page;
  expect(canaryRecordErrors(copy)).toEqual([
    expect.stringContaining("results.page"),
  ]);
});

test("a valid record passes the validator with no error", () => {
  expect(canaryRecordErrors(buildCanaryRecord(observed([4, 5])))).toEqual([]);
});

test("the serializer writes one JSON line that reads back as the same record", () => {
  const record = buildCanaryRecord(
    observed([4, 6], {
      ...RESULTS,
      stream: { ok: false, status: null, error: "timeout" },
    }),
  );
  const line = serializeCanaryRecord(record);
  expect(line).not.toContain("\n");
  expect(JSON.parse(line)).toEqual(record);
});

test("the required fields in the schema file are the fields the validator checks", () => {
  const schema = JSON.parse(
    readFileSync(
      new URL(
        "../../../../infra/catalog/schemas/canary-record.schema.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as { required: string[]; properties: { results: { required: string[] } } };
  expect([...schema.required].sort()).toEqual([...FIELDS].sort());
  expect([...schema.properties.results.required].sort()).toEqual(
    [...CALLS].sort(),
  );
  for (const field of FIELDS) {
    const copy = structuredClone(buildCanaryRecord(observed([4, 5])));
    delete (copy as unknown as Record<string, unknown>)[field];
    expect(canaryRecordErrors(copy)).toEqual([expect.stringContaining(field)]);
  }
  for (const call of CALLS) {
    const copy = structuredClone(buildCanaryRecord(observed([4, 5])));
    delete (copy.results as Partial<CanaryCallResults>)[
      call as keyof CanaryCallResults
    ];
    expect(canaryRecordErrors(copy)).toEqual([
      expect.stringContaining(`results.${call}`),
    ]);
  }
});
