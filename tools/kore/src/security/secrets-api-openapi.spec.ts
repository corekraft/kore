import { readFile } from "node:fs/promises";
import { expect, test, vi } from "vitest";
import {
  handleSecretsRequest,
  type Caller,
  type SecretsDependencies,
  type SecretsRequest,
} from "./secrets-api.js";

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
  parameters?: Array<{ name: string; in: string }>;
  requestBody?: unknown;
  responses: Record<string, Response>;
}

interface Document {
  paths: Record<string, Partial<Record<"get" | "put", Operation>>>;
  components: {
    securitySchemes: Record<string, { type: string; scheme: string }>;
    schemas: Record<string, Schema>;
  };
}

type Method = "get" | "put";

const writePath = "/v1/suborgs/{suborg}/secrets/{service}/{name}";
const listPath = "/v1/suborgs/{suborg}/secrets";

const fake = (...parts: string[]): string => parts.join("-");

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

function documentedFields(
  document: Document,
  operation: Operation,
  status: number,
): string[] {
  const response = operation.responses[String(status)];
  if (response === undefined) {
    throw new Error(
      `The document has no ${status} response for ${operation.operationId}. Add the ${status} response to secrets-api.openapi.json.`,
    );
  }
  const schema = response.content?.["application/json"]?.schema;
  if (schema === undefined) {
    return [];
  }
  const resolved =
    schema.$ref === undefined ? schema : schemaNamed(document, schema.$ref);
  return Object.keys(resolved.properties ?? {});
}

const tokens: Record<string, Caller> = {
  [fake("token", "acme", "writer")]: { suborg: "acme", roles: ["write"] },
  [fake("token", "acme", "reader")]: { suborg: "acme", roles: ["read"] },
  [fake("token", "globex", "writer")]: {
    suborg: "globex",
    roles: ["write", "read"],
  },
};

function dependencies(writeFails = false): SecretsDependencies {
  const write = writeFails
    ? vi.fn(async () => {
        throw new Error("the store is down");
      })
    : vi.fn(async () => ({ version: 3 }));
  return {
    verifier: { verify: async (token: string) => tokens[token] },
    store: {
      write,
      list: vi.fn(async () => [
        { name: "billing/api-key", versions: [1, 2, 3] },
      ]),
    },
    log: vi.fn(),
  };
}

const bearer = (token: string | undefined) =>
  token === undefined ? undefined : `Bearer ${token}`;

const putRequest = (
  token: string | undefined,
  options: { path?: string; body?: string } = {},
): SecretsRequest => ({
  method: "PUT",
  path: options.path ?? "/v1/suborgs/acme/secrets/billing/api-key",
  authorization: bearer(token),
  body:
    options.body ?? JSON.stringify({ value: fake("value", "under", "test") }),
});

const listRequest = (
  token: string | undefined,
  path = "/v1/suborgs/acme/secrets",
): SecretsRequest => ({
  method: "GET",
  path,
  authorization: bearer(token),
});

test("declares exactly the write route and the list route of the secrets API", async () => {
  const document = await loadDocument();
  expect(Object.keys(document.paths).sort()).toEqual(
    [listPath, writePath].sort(),
  );
  expect(Object.keys(document.paths[writePath] ?? {})).toEqual(["put"]);
  expect(Object.keys(document.paths[listPath] ?? {})).toEqual(["get"]);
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

interface HandlerCase {
  method: Method;
  request: SecretsRequest;
  deps: SecretsDependencies;
}

function handlerCases(): HandlerCase[] {
  return [
    {
      method: "put",
      request: putRequest(fake("token", "acme", "writer")),
      deps: dependencies(),
    },
    { method: "put", request: putRequest(undefined), deps: dependencies() },
    {
      method: "put",
      request: putRequest(fake("token", "nobody")),
      deps: dependencies(),
    },
    {
      method: "put",
      request: putRequest(fake("token", "globex", "writer")),
      deps: dependencies(),
    },
    {
      method: "put",
      request: putRequest(fake("token", "acme", "reader")),
      deps: dependencies(),
    },
    {
      method: "put",
      request: putRequest(fake("token", "acme", "writer"), {
        path: "/v1/suborgs/acme/secrets/Billing/api-key",
      }),
      deps: dependencies(),
    },
    {
      method: "put",
      request: putRequest(fake("token", "acme", "writer"), {
        body: "not json",
      }),
      deps: dependencies(),
    },
    {
      method: "put",
      request: putRequest(fake("token", "acme", "writer")),
      deps: dependencies(true),
    },
    {
      method: "get",
      request: listRequest(fake("token", "acme", "reader")),
      deps: dependencies(),
    },
    { method: "get", request: listRequest(undefined), deps: dependencies() },
    {
      method: "get",
      request: listRequest(fake("token", "globex", "writer")),
      deps: dependencies(),
    },
    {
      method: "get",
      request: listRequest(fake("token", "acme", "writer")),
      deps: dependencies(),
    },
  ];
}

test("documents each status code and error body that the handler returns for a secrets route", async () => {
  const document = await loadDocument();
  const seen: Record<Method, Set<number>> = { put: new Set(), get: new Set() };

  for (const { method, request, deps } of handlerCases()) {
    const response = await handleSecretsRequest(request, deps);
    seen[method].add(response.status);
    const operation = operationOf(
      document,
      method === "put" ? writePath : listPath,
      method,
    );
    expect(
      documentedFields(document, operation, response.status),
      `${method} ${request.path} answered ${response.status}`,
    ).toEqual(expect.arrayContaining(Object.keys(response.body)));
  }

  expect([...seen.put].sort()).toEqual([200, 400, 401, 403, 502]);
  expect([...seen.get].sort()).toEqual([200, 401, 403]);
});
