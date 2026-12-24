import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

export const fixturePath =
  "tools/kore/integration/config/keycloak-provider-crds.jsonl";
export const pinPath =
  "infra/environments/common/values/keycloak-provider.yaml";
export const orphanPolicies = ["Observe", "Create", "Update", "LateInitialize"];

export interface Schema {
  type?: string;
  enum?: unknown[];
  properties?: Record<string, Schema>;
  items?: Schema;
  additionalProperties?: boolean | Schema;
  "x-kubernetes-preserve-unknown-fields"?: boolean;
}

export interface Definition {
  group: string;
  kind: string;
  versions: { name: string; openAPIV3Schema: Schema }[];
}

export interface Fixture {
  package: string | undefined;
  customResourceDefinitions: Definition[];
}

export interface ManagedObject {
  apiVersion: string;
  kind: string;
  metadata: { name: string };
  spec?: Record<string, unknown>;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const managedGroups = [
  "openidclient.keycloak.m.crossplane.io",
  "openidgroup.keycloak.m.crossplane.io",
];

export const isManaged = (object: ManagedObject): boolean =>
  managedGroups.some((apiGroup) =>
    object.apiVersion.startsWith(`${apiGroup}/`),
  );

export const isProviderObject = (
  object: ManagedObject,
  fixture: Fixture,
): boolean =>
  fixture.customResourceDefinitions.some((definition) =>
    object.apiVersion.startsWith(`${definition.group}/`),
  );

export function fixtureFrom(text: string): Fixture {
  const [header = {}, ...definitions] = text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
  return {
    package: header.package as string | undefined,
    customResourceDefinitions: definitions as unknown as Definition[],
  };
}

export async function loadFixture(): Promise<Fixture> {
  const root = await findRoot();
  return fixtureFrom(readFileSync(join(root, fixturePath), "utf8"));
}

export async function pinnedPackage(): Promise<string> {
  const root = await findRoot();
  const pin = parse(readFileSync(join(root, pinPath), "utf8")) as {
    package: string;
  };
  return pin.package;
}

export function versionSchema(
  fixture: Fixture,
  apiGroup: string,
  kind: string,
  version: string,
): Schema {
  const served = fixture.customResourceDefinitions
    .find(
      (candidate) => candidate.group === apiGroup && candidate.kind === kind,
    )
    ?.versions.find((candidate) => candidate.name === version);
  if (served === undefined) {
    throw new Error(
      `${fixturePath} holds no ${version} schema of ${kind} in ${apiGroup}. Add it from the pinned package.`,
    );
  }
  return served.openAPIV3Schema;
}

export function requireProperty(schema: Schema, name: string): Schema {
  const property = schema.properties?.[name];
  if (property === undefined) {
    throw new Error(`The schema names no ${name} field.`);
  }
  return property;
}

export function specSchema(
  fixture: Fixture,
  apiGroup: string,
  kind: string,
  version: string,
): Schema {
  return requireProperty(
    versionSchema(fixture, apiGroup, kind, version),
    "spec",
  );
}

function typeMatches(value: unknown, type: string): boolean {
  switch (type) {
    case "string":
      return typeof value === "string";
    case "boolean":
      return typeof value === "boolean";
    case "integer":
    case "number":
      return typeof value === "number";
    case "array":
      return Array.isArray(value);
    case "object":
      return isPlainObject(value);
    default:
      return true;
  }
}

export function valueProblems(
  value: unknown,
  schema: Schema,
  path: string,
): string[] {
  if (value === null || value === undefined) {
    return [];
  }
  if (schema.enum !== undefined && !schema.enum.includes(value)) {
    const allowed = schema.enum.map((item) => JSON.stringify(item)).join(", ");
    return [
      `${path} is ${JSON.stringify(value)}. Use one of ${allowed}, the values the schema allows.`,
    ];
  }
  if (schema.type !== undefined && !typeMatches(value, schema.type)) {
    return [
      `${path} is ${JSON.stringify(value)}, but the schema takes a ${schema.type} there.`,
    ];
  }
  if (Array.isArray(value)) {
    const items = schema.items;
    return items === undefined
      ? []
      : value.flatMap((item, index) =>
          valueProblems(item, items, `${path}[${index}]`),
        );
  }
  if (!isPlainObject(value)) {
    return [];
  }
  if (schema["x-kubernetes-preserve-unknown-fields"] === true) {
    return [];
  }
  if (
    schema.properties === undefined &&
    schema.additionalProperties === undefined
  ) {
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) => {
    const childPath = `${path}.${key}`;
    const property = schema.properties?.[key];
    if (property !== undefined) {
      return valueProblems(child, property, childPath);
    }
    if (typeof schema.additionalProperties === "object") {
      return valueProblems(child, schema.additionalProperties, childPath);
    }
    if (schema.additionalProperties === true) {
      return [];
    }
    const names = Object.keys(schema.properties ?? {}).join(", ");
    return [
      `${childPath} is not a field that the schema names. Remove it, or use one of: ${names}.`,
    ];
  });
}

export function schemaProblems(
  object: ManagedObject,
  fixture: Fixture,
): string[] {
  const name = `${object.kind} ${object.metadata.name}`;
  const [apiGroup = "", version = ""] = object.apiVersion.split("/");
  const definition = fixture.customResourceDefinitions.find(
    (candidate) =>
      candidate.group === apiGroup && candidate.kind === object.kind,
  );
  if (definition === undefined) {
    return [
      `${name} has no schema in ${fixturePath}. Add the CRD of ${object.kind} from the pinned package.`,
    ];
  }
  if (!definition.versions.some((candidate) => candidate.name === version)) {
    return [
      `${name} is ${object.apiVersion}, and ${fixturePath} holds no ${version} schema of ${object.kind}. Add that version from the pinned package.`,
    ];
  }
  return valueProblems(
    object,
    versionSchema(fixture, apiGroup, object.kind, version),
    name,
  );
}

export function packageProblems(fixture: Fixture, pinned: string): string[] {
  if (fixture.package === pinned) {
    return [];
  }
  return [
    `${fixturePath} names the package ${JSON.stringify(fixture.package)}, but ${pinPath} pins ${JSON.stringify(pinned)}. Regenerate the fixture from the pinned package.`,
  ];
}

export function orphanProblems(object: ManagedObject): string[] {
  const name = `${object.kind} ${object.metadata.name}`;
  const problems: string[] = [];
  if (object.spec?.deletionPolicy !== undefined) {
    problems.push(
      `${name} sets spec.deletionPolicy, which is unknown to the namespaced kinds. Remove it.`,
    );
  }
  const policies = object.spec?.managementPolicies;
  if (JSON.stringify(policies) !== JSON.stringify(orphanPolicies)) {
    problems.push(
      `${name} has spec.managementPolicies ${JSON.stringify(policies)}. Use ${JSON.stringify(orphanPolicies)}, which names no Delete and no *.`,
    );
  }
  return problems;
}
