import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";

test("the component schema declares applicationNamespace as a boolean that the platform namespace lists leave out", async () => {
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
          properties: {
            applicationNamespace?: { type: string; description: string };
          };
        };
      };
    };
  };
  const property =
    schema.properties.components.items.properties.applicationNamespace;
  expect(property).toMatchObject({ type: "boolean" });
  expect(property?.description).toMatch(
    /application namespace\. The platform namespace lists leave its namespace out/,
  );
});
