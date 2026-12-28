import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "./index.js";

interface FlagServiceRecord {
  spec: {
    organization?: unknown;
    environments?: unknown;
    components?: Record<string, unknown>;
    databases?: Record<string, unknown>[];
  };
}

async function flagServiceRecord(): Promise<FlagServiceRecord> {
  const root = await findRoot();
  const text = await readFile(
    join(root, "infra/services/flag-service.yaml"),
    "utf8",
  );
  return JSON.parse(text) as FlagServiceRecord;
}

test("the flag service record names the platform organization", async () => {
  const { spec } = await flagServiceRecord();
  expect(spec.organization).toBe("platform");
});

test("the flag service record lists only the local environment", async () => {
  const { spec } = await flagServiceRecord();
  expect(spec.environments).toEqual(["local"]);
});

test("the flag service record names the bff component", async () => {
  const { spec } = await flagServiceRecord();
  expect(spec.components?.["bff"]).toEqual({});
});

test("the flag service record names no frontend component", async () => {
  const { spec } = await flagServiceRecord();
  expect(Object.keys(spec.components ?? {})).not.toContain("frontend");
});

test("the flag service record holds one database claim", async () => {
  const { spec } = await flagServiceRecord();
  expect(spec.databases).toHaveLength(1);
});

test("the flag service record names its database claim flag-service-db", async () => {
  const { spec } = await flagServiceRecord();
  expect(spec.databases?.[0]?.["name"]).toBe("flag-service-db");
});

test("the flag service record gives its database claim version 18", async () => {
  const { spec } = await flagServiceRecord();
  expect(spec.databases?.[0]?.["version"]).toBe(18);
});

test("the flag service record gives its database claim a 1Gi size", async () => {
  const { spec } = await flagServiceRecord();
  expect(spec.databases?.[0]?.["size"]).toBe("1Gi");
});

test("the flag service record keeps the data of its database claim when the workload goes", async () => {
  const { spec } = await flagServiceRecord();
  expect(spec.databases?.[0]?.["retentionPolicy"]).toBe("Retain");
});

test("the flag service record turns backup off on its database claim", async () => {
  const { spec } = await flagServiceRecord();
  expect(spec.databases?.[0]?.["backup"]).toBe(false);
});
