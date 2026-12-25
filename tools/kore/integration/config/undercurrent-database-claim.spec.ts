import { readFile } from "node:fs/promises";
import { afterEach, expect, test } from "vitest";
import { parseRecord } from "../../src/config/index.js";
import { dir, fixture, type Fixture } from "./app-records-support.js";

const undercurrentRecord = new URL(
  "../../../../infra/services/undercurrent.yaml",
  import.meta.url,
);

const databaseEntry = {
  name: "undercurrent-db",
  version: 18,
  size: "1Gi",
  retentionPolicy: "Retain",
  backup: true,
};

interface RecordManifest {
  metadata: { name: string; annotations?: Record<string, string> };
  spec: { databases?: unknown[] } & Record<string, unknown>;
}

async function committedRecord(): Promise<RecordManifest> {
  return (await parseRecord(
    "infra/services/undercurrent.yaml",
    await readFile(undercurrentRecord, "utf8"),
  )) as RecordManifest;
}

const made: Fixture[] = [];

async function repo(...args: Parameters<typeof fixture>): Promise<Fixture> {
  const created = await fixture(...args);
  made.push(created);
  return created;
}

afterEach(async () => {
  for (const created of made.splice(0)) {
    await created.remove();
  }
});

async function localSpecFile(spec: Record<string, unknown>): Promise<Fixture> {
  return repo({
    [`${dir}/undercurrent.json`]: JSON.stringify({
      apiVersion: "platform.kore.dev/v1alpha1",
      kind: "Service",
      metadata: { name: "undercurrent" },
      spec,
    }),
  });
}

test("the Undercurrent Service record claims one database, undercurrent-db, that keeps its data and declares backup true", async () => {
  const { spec } = await committedRecord();
  expect(spec.databases).toEqual([databaseEntry]);
});

test("the Undercurrent Service record names its source repository, github.com/corekraft/undercurrent", async () => {
  const { spec } = await committedRecord();
  expect(spec.repository).toBe("github.com/corekraft/undercurrent");
});

test("the committed Undercurrent record passes the Service schema that the chart declares", async () => {
  const { spec } = await committedRecord();
  const f = await localSpecFile(spec);
  expect(await f.check({ backupTarget: true })).toEqual({
    errors: [],
    warnings: [],
  });
});

test("a database entry without size fails the Service schema, and the error names size", async () => {
  const { spec } = await committedRecord();
  const withoutSize = {
    name: databaseEntry.name,
    version: databaseEntry.version,
    retentionPolicy: databaseEntry.retentionPolicy,
    backup: databaseEntry.backup,
  };
  const f = await localSpecFile({ ...spec, databases: [withoutSize] });
  expect((await f.check({ backupTarget: true })).errors).toEqual([
    expect.stringContaining("size is required"),
  ]);
});
