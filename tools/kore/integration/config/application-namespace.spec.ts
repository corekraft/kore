import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { loadRepository } from "../../src/config/index.js";

test("the component schema declares applicationNamespace as a boolean that platform namespace lists leave out", async () => {
  const schema = JSON.parse(
    await readFile(
      new URL(
        "../../../../infra/catalog/schemas/components.schema.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as {
    properties: {
      components: {
        items: {
          properties: { applicationNamespace?: { type?: string; description?: string } };
        };
      };
    };
  };
  const property =
    schema.properties.components.items.properties.applicationNamespace;

  expect(property?.type).toBe("boolean");
  expect(property?.description).toMatch(/application namespace/);
  expect(property?.description).toMatch(/platform namespace lists/);
});

test("only kore-grants-certificate in the grants namespace sets applicationNamespace, and it is true", async () => {
  const repository = await loadRepository("local");
  const marked = repository.catalog.components.filter(
    ({ applicationNamespace }) => applicationNamespace !== undefined,
  );

  expect(
    marked.map(({ name, namespace, applicationNamespace }) => ({
      name,
      namespace,
      applicationNamespace,
    })),
  ).toEqual([
    {
      name: "kore-grants-certificate",
      namespace: "grants",
      applicationNamespace: true,
    },
  ]);
});

test.each(["local", "vps", "managed-example", "nonprod", "prod"])(
  "the real catalog loads and validates in %s with applicationNamespace",
  async (environment) => {
    const repository = await loadRepository(environment);
    assert.ok(repository.catalog.components.length > 0);
  },
);
