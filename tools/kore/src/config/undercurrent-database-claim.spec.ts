import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { specFileErrors } from "./app-record-rules.js";

const undercurrentRecord = fileURLToPath(
  new URL("../../../../infra/services/undercurrent.yaml", import.meta.url),
);

const databaseEntry = {
  name: "undercurrent-db",
  version: 18,
  size: "1Gi",
  retentionPolicy: "Retain",
  backup: false,
};

const databaseXrdSpec = {
  type: "object",
  required: ["organization", "environments"],
  properties: {
    organization: { type: "string" },
    environments: { type: "array" },
    components: { type: "object" },
    databases: {
      type: "array",
      items: {
        type: "object",
        required: ["name", "version", "size", "retentionPolicy"],
        properties: {
          name: {
            type: "string",
            pattern: "^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$",
          },
          version: { type: "integer", enum: [16, 17, 18] },
          size: { type: "string", pattern: "^[1-9][0-9]*Gi$" },
          retentionPolicy: { type: "string", enum: ["Delete", "Retain"] },
          backup: { type: "boolean" },
        },
      },
    },
  },
};

function undercurrentSpecErrors(databases: unknown[]): string[] {
  return specFileErrors({
    file: "infra/environments/local/services/undercurrent.json",
    stem: "undercurrent",
    manifest: {
      apiVersion: "platform.kore.dev/v1alpha1",
      kind: "Service",
      metadata: { name: "undercurrent" },
      spec: {
        organization: "canary",
        environments: ["local"],
        components: { frontend: {}, bff: {} },
        databases,
      },
    },
    xrdSpec: databaseXrdSpec,
  });
}

test("the Undercurrent Service record claims one database, undercurrent-db, that keeps its data and takes no backup", async () => {
  const record = JSON.parse(await readFile(undercurrentRecord, "utf8")) as {
    spec: { databases?: unknown };
  };
  expect(record.spec.databases).toEqual([databaseEntry]);
});

test("a database entry that names its size, version and retention passes the Service schema", () => {
  expect(undercurrentSpecErrors([databaseEntry])).toEqual([]);
});

test("a database entry without size fails the Service schema, and the error names size", () => {
  const withoutSize = {
    name: databaseEntry.name,
    version: databaseEntry.version,
    retentionPolicy: databaseEntry.retentionPolicy,
    backup: databaseEntry.backup,
  };
  expect(undercurrentSpecErrors([withoutSize])).toEqual([
    expect.stringContaining("size is required"),
  ]);
});
