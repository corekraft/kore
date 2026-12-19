import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { parseRecord } from "./yaml-record.js";

const file = "infra/services/shop.yaml";

const blockRecord = `apiVersion: platform.kore.dev/v1alpha1
kind: Service
metadata:
  name: shop
spec:
  organization: platform
  environments:
    - local
`;

const jsonRecord = JSON.stringify({
  apiVersion: "platform.kore.dev/v1alpha1",
  kind: "Service",
  metadata: { name: "shop" },
  spec: { organization: "platform", environments: ["local"] },
});

test("a record in block style gives the same object as the same record in JSON", async () => {
  expect(await parseRecord(file, blockRecord)).toEqual(JSON.parse(jsonRecord));
});

test("a record with a duplicate key is refused, and the error names the file and the fault", async () => {
  await expect(
    parseRecord(file, "kind: Service\nkind: Service\n"),
  ).rejects.toThrow(
    /^infra\/services\/shop\.yaml: a registration must be valid YAML, in block or flow style: .*Map keys must be unique/,
  );
});

test("a record with an alias is refused, and the error names the file and the fault", async () => {
  await expect(
    parseRecord(file, "kind: &kind Service\nspec: *kind\n"),
  ).rejects.toThrow(
    /^infra\/services\/shop\.yaml: a registration must be valid YAML, in block or flow style: .*alias/i,
  );
});

test("a record with a syntax fault is refused, and the error names the file and the line of the fault", async () => {
  await expect(
    parseRecord(file, "kind: Service\n  metadata: [\n"),
  ).rejects.toThrow(
    /^infra\/services\/shop\.yaml: a registration must be valid YAML, in block or flow style: .*line \d+/,
  );
});

test("a missing yaml package fails with an error that names the kore-backup image and the package, and shows no stack trace", async () => {
  vi.resetModules();
  vi.doMock("yaml", () => {
    throw new Error("Cannot find package 'yaml'");
  });
  const { parseRecord: parseWithoutPackage } = await import("./yaml-record.js");
  const failure = await parseWithoutPackage(file, blockRecord).then(
    () => undefined,
    (error: unknown) => error as Error,
  );
  vi.doUnmock("yaml");
  expect(failure).toBeInstanceOf(Error);
  expect(failure?.message).toMatch(/package yaml/);
  expect(failure?.message).toMatch(/kore-backup image/);
  expect(failure?.message).not.toMatch(/\n\s+at /);
});

test("the module loads the yaml package only when a record is parsed, so no import of it runs at start", () => {
  const source = readFileSync(
    new URL("./yaml-record.ts", import.meta.url),
    "utf8",
  );
  expect(source).not.toMatch(/^import[^\n]*from "yaml"/m);
  expect(source).toMatch(/await import\("yaml"\)/);
});
