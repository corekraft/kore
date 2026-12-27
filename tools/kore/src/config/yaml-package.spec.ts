import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const sourceRoot = fileURLToPath(new URL("../", import.meta.url));
const valueImportOfYaml =
  /^(?:import|export)\s+(?!type\s)[^;]*?\bfrom\s+["']yaml["']/m;

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(path);
    }
    const production =
      entry.name.endsWith(".ts") &&
      !entry.name.endsWith(".spec.ts") &&
      !entry.name.endsWith(".d.ts");
    return production ? [path] : [];
  });
}

test("the CLI loads without the yaml package: no source file imports a value from it at load time", () => {
  const offenders = sourceFiles(sourceRoot)
    .filter((path) => valueImportOfYaml.test(readFileSync(path, "utf8")))
    .map((path) => relative(sourceRoot, path));
  expect(
    offenders,
    "load yaml with loadYaml from config/yaml-package.ts, inside the function that reads YAML",
  ).toEqual([]);
});
