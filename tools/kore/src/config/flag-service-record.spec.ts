import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "./index.js";

interface FlagServiceRecord {
  spec: {
    organization?: unknown;
    environments?: unknown;
    components?: Record<string, unknown>;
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

test("the flag service record holds no database claim", async () => {
  const { spec } = await flagServiceRecord();
  expect(spec).not.toHaveProperty("databases");
});
