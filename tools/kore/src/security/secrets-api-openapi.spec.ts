import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";

interface Schema {
  $ref?: string;
  type?: string;
  properties?: Record<string, Schema>;
}

interface Response {
  description: string;
  content?: { "application/json": { schema: Schema } };
}

interface Operation {
  operationId?: string;
  security?: Array<Record<string, string[]>>;
  parameters?: Array<{ name: string; in: string; description?: string }>;
  requestBody?: unknown;
  responses: Record<string, Response>;
}

interface Document {
  paths: Record<string, Partial<Record<"get" | "put" | "delete", Operation>>>;
  components: {
    securitySchemes: Record<string, { type: string; scheme: string }>;
    schemas: Record<string, Schema>;
  };
}

type Method = "get" | "put" | "delete";

const writePath = "/v1/suborgs/{suborg}/secrets/{service}/{name}";
const listPath = "/v1/suborgs/{suborg}/secrets";

async function loadDocument(): Promise<Document> {
  const text = await readFile(
    new URL("./secrets-api.openapi.json", import.meta.url),
    "utf8",
  );
  return JSON.parse(text) as Document;
}

function operationOf(
  document: Document,
  path: string,
  method: Method,
): Operation {
  const operation = document.paths[path]?.[method];
  if (operation === undefined) {
    throw new Error(
      `The document has no ${method} operation at ${path}. Add it to secrets-api.openapi.json.`,
    );
  }
  return operation;
}

function listOperations(document: Document): Operation[] {
  return Object.values(document.paths).flatMap((methods) =>
    Object.values(methods),
  );
}

function schemaNamed(document: Document, ref: string): Schema {
  const name = ref.slice("#/components/schemas/".length);
  const schema = document.components.schemas[name];
  if (schema === undefined) {
    throw new Error(
      `The reference ${ref} names no schema. Add ${name} under components.schemas in secrets-api.openapi.json.`,
    );
  }
  return schema;
}

function fieldNamesOf(
  node: unknown,
  document: Document,
  seen = new Set<string>(),
): string[] {
  if (Array.isArray(node)) {
    return node.flatMap((item) => fieldNamesOf(item, document, seen));
  }
  if (typeof node !== "object" || node === null) {
    return [];
  }
  return Object.entries(node).flatMap(([key, child]) => {
    if (key === "$ref" && typeof child === "string") {
      if (seen.has(child)) {
        return [];
      }
      seen.add(child);
      return fieldNamesOf(schemaNamed(document, child), document, seen);
    }
    const nested = fieldNamesOf(child, document, seen);
    return key === "properties" && typeof child === "object" && child !== null
      ? [...Object.keys(child), ...nested]
      : nested;
  });
}

test("declares exactly the write route, the delete on it, and the list route of the secrets API", async () => {
  const document = await loadDocument();
  expect(Object.keys(document.paths).sort()).toEqual(
    [listPath, writePath].sort(),
  );
  expect(Object.keys(document.paths[writePath] ?? {}).sort()).toEqual([
    "delete",
    "put",
  ]);
  expect(Object.keys(document.paths[listPath] ?? {})).toEqual(["get"]);
});

test("documents the delete with an If-Match header that names the current version, and the answers 412 and 428", async () => {
  const document = await loadDocument();
  const operation = operationOf(document, writePath, "delete");
  const places = (operation.parameters ?? []).map(
    (parameter) => `${parameter.in}:${parameter.name}`,
  );
  expect(places).toContain("header:If-Match");
  expect(Object.keys(operation.responses)).toEqual(
    expect.arrayContaining(["200", "400", "403", "409", "412", "428", "502"]),
  );
});

test("takes the PUT value only in a JSON request body, with no query parameter", async () => {
  const document = await loadDocument();
  const put = operationOf(document, writePath, "put");
  expect(put.requestBody).toMatchObject({
    required: true,
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/PutSecretBody" },
      },
    },
  });
  expect(
    (put.parameters ?? []).filter((parameter) => parameter.in !== "path"),
  ).toEqual([]);
});

test("no response schema of the secrets API has a field named value", async () => {
  const document = await loadDocument();
  const responses = listOperations(document).flatMap((operation) =>
    Object.values(operation.responses),
  );
  const fields = fieldNamesOf(responses, document);
  expect(fields).toContain("version");
  expect(fields).not.toContain("value");
});

test("states the reserved kore- prefix in the service parameter and in the 400 text of the write route", async () => {
  const document = await loadDocument();
  const put = operationOf(document, writePath, "put");
  const service = (put.parameters ?? []).find(
    (parameter) => parameter.name === "service",
  );
  expect(service?.description).toContain("starts with kore-");
  expect(put.responses["400"]?.description).toContain("starts with kore-");
});

test("states the reserved kore- service refusal as a 400 of the delete on the write route", async () => {
  const document = await loadDocument();
  const remove = operationOf(document, writePath, "delete");
  expect(remove.responses["400"]?.description).toContain("starts with kore-");
});

test("states the reserved suborg names in the suborg parameter and in the 400 text of the write route and of the list route", async () => {
  const document = await loadDocument();
  const put = operationOf(document, writePath, "put");
  const list = operationOf(document, listPath, "get");
  const suborg = (operation: Operation) =>
    (operation.parameters ?? []).find(
      (parameter) => parameter.name === "suborg",
    );
  const reservedPrefix = "A suborg that starts with kore- is refused";
  const roleWords =
    "A suborg that starts with removal-, credentials- or workers- is refused, because each of those words is part of a role name of this stack";
  const anySuborg =
    "The name any-suborg is refused too, because this stack keeps it for one of its roles";
  for (const text of [
    suborg(put)?.description,
    suborg(list)?.description,
    put.responses["400"]?.description,
    list.responses["400"]?.description,
  ]) {
    expect(text).toContain(reservedPrefix);
    expect(text).toContain(roleWords);
    expect(text).toContain(anySuborg);
  }
});

test("gives each operation an operationId and states the bearer security", async () => {
  const document = await loadDocument();
  expect(document.components.securitySchemes).toEqual({
    bearer: expect.objectContaining({ type: "http", scheme: "bearer" }),
  });
  for (const operation of listOperations(document)) {
    expect(operation.operationId).toMatch(/^[a-z][A-Za-z]*$/);
    expect(operation.security).toEqual([{ bearer: [] }]);
  }
});
