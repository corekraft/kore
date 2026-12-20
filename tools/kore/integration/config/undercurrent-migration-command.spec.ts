import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { parseRecord } from "../../src/config/index.js";

const undercurrentRecord = new URL(
  "../../../../infra/services/undercurrent.yaml",
  import.meta.url,
);

const migrateArgv = [
  "java",
  "-cp",
  "/app/app.jar:/app/libs/*",
  "dev.kore.bff.migration.MigrateKt",
];

test("the Undercurrent Service record runs its migration as the migrate class of the BFF image, as argv", async () => {
  const manifest = (await parseRecord(
    "infra/services/undercurrent.yaml",
    await readFile(undercurrentRecord, "utf8"),
  )) as { spec: { migration?: unknown } };
  expect(manifest.spec.migration).toEqual({ command: migrateArgv });
});
