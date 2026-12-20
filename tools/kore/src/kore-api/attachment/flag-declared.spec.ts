import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "../../config/index.js";
import { attachmentFlag } from "./flag.js";

const environments = ["local", "vps", "nonprod", "prod", "managed-example"];

interface EnvironmentFile {
  features?: Record<string, unknown>;
}

interface FlagCatalog {
  flags: { name: string; kind: string; applies: string[] }[];
}

async function readJsonFile<T>(relativePath: string): Promise<T> {
  const root = await findRoot();
  return JSON.parse(await readFile(join(root, relativePath), "utf8")) as T;
}

test.each(environments)(
  "keeps kore-api-attachment off in the %s environment",
  async (name) => {
    const environment = await readJsonFile<EnvironmentFile>(
      `infra/environments/${name}/environment.yaml`,
    );
    expect(
      environment.features?.[attachmentFlag],
      `infra/environments/${name}/environment.yaml must set "${attachmentFlag}": false in its features block`,
    ).toBe(false);
  },
);

test("declares kore-api-attachment once in the flag catalog, as a feature for the five environments", async () => {
  const catalog = await readJsonFile<FlagCatalog>("infra/catalog/flags.yaml");
  const entries = catalog.flags.filter(
    (entry) => entry.name === attachmentFlag,
  );
  expect(
    entries,
    `infra/catalog/flags.yaml must hold exactly one entry named "${attachmentFlag}"`,
  ).toHaveLength(1);
  const [entry] = entries;
  expect(entry?.kind).toBe("feature");
  expect([...(entry?.applies ?? [])].sort()).toEqual([...environments].sort());
});
