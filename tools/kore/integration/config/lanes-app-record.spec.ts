import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { expect, test } from "vitest";
import {
  findRoot,
  loadRepository,
  validateRepository,
} from "../../src/config/index.js";

interface LanesRecord {
  metadata: { name: string };
  spec: {
    organization: string;
    environments: string[];
    repository: string;
    path: string;
    components: Record<string, unknown>;
    gateway: string;
    databases?: unknown[];
  };
}

async function lanesRecord(): Promise<LanesRecord> {
  const root = await findRoot();
  const text = await readFile(join(root, "infra/services/lanes.yaml"), "utf8");
  return parse(text) as LanesRecord;
}

test("the Service record is named lanes and the platform organization owns it", async () => {
  const record = await lanesRecord();
  expect(record.metadata.name).toBe("lanes");
  expect(record.spec.organization).toBe("platform");
});

test("the Lanes record declares nonprod as its only environment", async () => {
  const record = await lanesRecord();
  expect(record.spec.environments).toEqual(["nonprod"]);
});

test("the Lanes record declares one bff component and no frontend", async () => {
  const record = await lanesRecord();
  expect(Object.keys(record.spec.components)).toEqual(["bff"]);
});

test("the Lanes record reads its source from apps/lanes in corekraft/kore", async () => {
  const record = await lanesRecord();
  expect(record.spec.repository).toBe("github.com/corekraft/kore");
  expect(record.spec.path).toBe("apps/lanes");
});

test("the Lanes record is reachable on the internal gateway and holds no database", async () => {
  const record = await lanesRecord();
  expect(record.spec.gateway).toBe("internal");
  expect(record.spec.databases).toBeUndefined();
});

test("the Lanes record waits on lanes-delivery, which stays off in every overlay", async () => {
  for (const environment of ["local", "vps", "managed-example", "nonprod", "prod"]) {
    const repository = await loadRepository(environment);
    expect(
      repository.environment.features?.["lanes-delivery"],
      environment,
    ).not.toBe(true);
  }
});

test("the repository accepts the Lanes record in the nonprod overlay", async () => {
  await validateRepository(await loadRepository("nonprod"));
});
