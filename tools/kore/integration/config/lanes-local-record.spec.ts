import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  findRoot,
  loadServiceRecords,
  parseRecord,
} from "../../src/config/index.js";

const localRecord = "infra/environments/local/records/lanes.yaml";

async function recordNamesFor(environment: string): Promise<string[]> {
  const root = await findRoot();
  return (await loadServiceRecords(root, environment)).map(
    (record) => record.name,
  );
}

test("the local environment carries the lanes Service record, from its local records folder", async () => {
  const names = await recordNamesFor("local");
  expect(names).toContain("lanes");
});

test("the lanes record names one database claim, lanes-db, on Postgres 18 with a retained backup", async () => {
  const root = await findRoot();
  const text = await readFile(join(root, localRecord), "utf8");
  const record = await parseRecord(localRecord, text);
  expect(record).toMatchObject({
    kind: "Service",
    metadata: { name: "lanes" },
    spec: {
      environments: ["local"],
      databases: [
        {
          name: "lanes-db",
          version: 18,
          size: "1Gi",
          retentionPolicy: "Retain",
          backup: true,
        },
      ],
    },
  });
});

test("kore-nonprod and kore-prod carry no lanes record, so the local record never reaches them", async () => {
  expect(await recordNamesFor("nonprod")).not.toContain("lanes");
  expect(await recordNamesFor("prod")).not.toContain("lanes");
});
