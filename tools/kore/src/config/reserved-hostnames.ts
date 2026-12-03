import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { schemaErrors, type SchemaNode } from "./schema-subset.js";

export type { SchemaNode } from "./schema-subset.js";

export const reservedHostnamesPath = "infra/catalog/reserved-hostnames.json";
export const reservedHostnamesSchemaPath =
  "infra/catalog/schemas/reserved-hostnames.schema.json";

export function reservedListErrors(
  file: string,
  manifest: unknown,
  schema: SchemaNode,
): string[] {
  const errors = schemaErrors(schema, manifest, "").map(
    (message) => `${file}: ${message}`,
  );
  const names = namesOf(manifest);
  if (names === undefined) {
    return errors;
  }
  const seen = new Set<string>();
  for (const name of names) {
    if (seen.has(name)) {
      errors.push(`${file}: names repeats "${name}": remove the repeat`);
    }
    seen.add(name);
  }
  return errors;
}

export function reservedCoverageErrors(
  file: string,
  names: ReadonlySet<string>,
  appNames: readonly string[],
): string[] {
  return appNames
    .filter((name) => !names.has(name))
    .map(
      (name) =>
        `${file}: names is missing "${name}", a suborg name the app model reserves (ADR 0165): add it, so no hostname claim takes a suborg's name`,
    );
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function namesOf(manifest: unknown): string[] | undefined {
  if (!isRecord(manifest) || !Array.isArray(manifest.names)) {
    return undefined;
  }
  return manifest.names.filter(
    (name): name is string => typeof name === "string",
  );
}

export interface ReservedHostnames {
  names: ReadonlySet<string>;
  errors: string[];
}

export async function readReservedHostnames(
  root: string,
): Promise<ReservedHostnames> {
  const file = reservedHostnamesPath;
  let text: string;
  try {
    text = await readFile(join(root, file), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return {
        names: new Set(),
        errors: [
          `${file}: the reserved-name list is missing; restore it, it names the labels no hostname claim may take (ADR 0159)`,
        ],
      };
    }
    throw error;
  }
  let manifest: unknown;
  try {
    manifest = JSON.parse(text) as unknown;
  } catch (error) {
    return {
      names: new Set(),
      errors: [
        `${file}: the reserved-name list must be strict JSON: ${String(error)}`,
      ],
    };
  }
  const schema = JSON.parse(
    await readFile(join(root, reservedHostnamesSchemaPath), "utf8"),
  ) as SchemaNode;
  return {
    names: new Set(namesOf(manifest) ?? []),
    errors: reservedListErrors(file, manifest, schema),
  };
}
