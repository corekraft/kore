import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { buildCanaryRecord, canaryRecordErrors } from "../src/cluster/index.js";

const SCHEMA = new URL(
  "../../../infra/catalog/schemas/canary-record.schema.json",
  import.meta.url,
);

const FIELDS = ["minute", "results", "sequences", "gap", "digest", "pod"];
const CALLS = ["page", "tileWrite", "tileRead", "stream"];
const OK = { ok: true, status: 200 } as const;

function validRecord() {
  return buildCanaryRecord({
    minute: "2026-12-06T10:15Z",
    results: { page: OK, tileWrite: OK, tileRead: OK, stream: OK },
    sequences: [4, 5],
    digest: `sha256:${"a".repeat(64)}`,
    pod: "undercurrent-web-7d9f4b6c5-x2k8p",
  });
}

type SchemaFile = {
  required: string[];
  properties: { results: { required: string[] } };
};

test("the required fields in the schema file are exactly the fields the validator checks", () => {
  const schema: SchemaFile = JSON.parse(readFileSync(SCHEMA, "utf8"));
  expect([...schema.required].sort()).toEqual([...FIELDS].sort());
  expect([...schema.properties.results.required].sort()).toEqual(
    [...CALLS].sort(),
  );
  for (const field of FIELDS) {
    const copy: Record<string, unknown> = { ...validRecord() };
    delete copy[field];
    expect(canaryRecordErrors(copy)).toEqual([expect.stringContaining(field)]);
  }
  for (const call of CALLS) {
    const results: Record<string, unknown> = { ...validRecord().results };
    delete results[call];
    expect(canaryRecordErrors({ ...validRecord(), results })).toEqual([
      expect.stringContaining(`results.${call}`),
    ]);
  }
});
