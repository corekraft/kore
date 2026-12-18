import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../../..");

const readJson = (path: string): unknown =>
  JSON.parse(readFileSync(join(ROOT, path), "utf8"));

interface CatalogEntry {
  name: string;
  gates?: unknown;
}

interface SchemaItem {
  properties: {
    gates: { type: string; items: { type: string }; description: string };
  };
}

const catalog = readJson("infra/catalog/flags.yaml") as {
  flags: CatalogEntry[];
};
const schema = readJson("infra/catalog/schemas/flags.schema.json") as {
  properties: { flags: { items: SchemaItem } };
};
const gatesSchema = schema.properties.flags.items.properties.gates;

const isStringList = (value: unknown): boolean =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

describe("the flag catalog declares gates as a list of path globs", () => {
  it("declares gates in the schema as an array of strings", () => {
    expect(gatesSchema.type).toBe("array");
    expect(gatesSchema.items.type).toBe("string");
  });

  it("gives every gates value in the catalog as an array of strings", () => {
    const gated = catalog.flags.filter((entry) => entry.gates !== undefined);
    expect(gated.length).toBeGreaterThan(0);
    expect(gated.every((entry) => isStringList(entry.gates))).toBe(true);
  });

  it("gates the flag-service entry to the apps/flagger folder", () => {
    const entry = catalog.flags.find((flag) => flag.name === "flag-service");
    expect(entry?.gates).toEqual(["apps/flagger/**"]);
  });

  it("states an intent in the schema description of gates", () => {
    expect(gatesSchema.description).toContain("intent");
  });
});
