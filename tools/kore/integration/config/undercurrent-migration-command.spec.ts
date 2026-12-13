import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";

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
  const manifest = JSON.parse(await readFile(undercurrentRecord, "utf8")) as {
    spec: { migration?: unknown };
  };
  expect(manifest.spec.migration).toEqual({ command: migrateArgv });
});
