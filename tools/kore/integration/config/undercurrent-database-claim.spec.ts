import { readFile } from "node:fs/promises";
import { afterEach, expect, test } from "vitest";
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
  backup: false,
};

interface RecordManifest {
  metadata: { name: string; annotations?: Record<string, string> };
  spec: { databases?: unknown[] } & Record<string, unknown>;
}

async function committedRecord(): Promise<RecordManifest> {
  return JSON.parse(
    await readFile(undercurrentRecord, "utf8"),
  ) as RecordManifest;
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

test("the Undercurrent Service record claims one database, undercurrent-db, that keeps its data and takes no backup", async () => {
  const { spec } = await committedRecord();
  expect(spec.databases).toEqual([databaseEntry]);
});

test("the committed Undercurrent record passes the Service schema that the chart declares", async () => {
  const { spec } = await committedRecord();
  const f = await localSpecFile(spec);
  expect(await f.check()).toEqual({ errors: [], warnings: [] });
});

test("the claim stays dark: golden-path-databases, which renders it, is off in every overlay", async () => {
  const overlays = await Promise.all(
    [
      "../../../../infra/environments/local/environment.yaml",
      "../../../../infra/environments/vps/environment.yaml",
      "../../../../infra/environments/managed-example/environment.yaml",
    ].map(async (path) => {
      const overlay = JSON.parse(
        await readFile(new URL(path, import.meta.url), "utf8"),
      ) as { features: Record<string, boolean> };
      return overlay.features["golden-path-databases"];
    }),
  );
  expect(overlays).toEqual([false, false, false]);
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
  expect((await f.check()).errors).toEqual([
    expect.stringContaining("size is required"),
  ]);
});
