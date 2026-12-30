import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, vi } from "vitest";
import {
  handleSecretsRequest,
  type Caller,
  type SecretsDependencies,
  type SecretsRequest,
} from "./secrets-api.js";
import { firstValueFacts } from "./secrets-first-value-gate.js";
import { refusesEveryRestorableBackup } from "./secrets-restorable-backup.js";

type Method = "get" | "put" | "delete";

interface Document {
  paths: Record<
    string,
    Partial<Record<Method, { responses: Record<string, unknown> }>>
  >;
}

interface Scenario {
  template: string;
  method: Method;
  request: SecretsRequest;
  storeRejects?: boolean;
}

const writeTemplate = "/v1/suborgs/{suborg}/secrets/{service}/{name}";
const listTemplate = "/v1/suborgs/{suborg}/secrets";
const putPath = "/v1/suborgs/acme/secrets/billing/api-key";
const listPath = "/v1/suborgs/acme/secrets";

const tokenFor = (role: string) => [role, randomUUID()].join("-");
const writer = tokenFor("writer");
const reader = tokenFor("reader");
const outsider = tokenFor("outsider");
const bearer = (token: string) => ["Bearer", token].join(" ");
const body = JSON.stringify({ value: randomUUID() });

const callers = new Map<string, Caller>([
  [writer, { suborg: "acme", roles: ["write"] }],
  [reader, { suborg: "acme", roles: ["read"] }],
  [outsider, { suborg: "globex", roles: ["read", "write"] }],
]);

const scenarios: Scenario[] = [
  {
    template: writeTemplate,
    method: "put",
    request: { method: "PUT", path: putPath, body },
  },
  {
    template: writeTemplate,
    method: "put",
    request: {
      method: "PUT",
      path: putPath,
      authorization: bearer(tokenFor("nobody")),
      body,
    },
  },
  {
    template: writeTemplate,
    method: "put",
    request: {
      method: "PUT",
      path: putPath,
      authorization: bearer(outsider),
      body,
    },
  },
  {
    template: writeTemplate,
    method: "put",
    request: {
      method: "PUT",
      path: putPath,
      authorization: bearer(reader),
      body,
    },
  },
  {
    template: writeTemplate,
    method: "put",
    request: {
      method: "PUT",
      path: "/v1/suborgs/acme/secrets/Billing/api-key",
      authorization: bearer(writer),
      body,
    },
  },
  {
    template: writeTemplate,
    method: "put",
    request: {
      method: "PUT",
      path: putPath,
      authorization: bearer(writer),
      body: JSON.stringify({ note: randomUUID() }),
    },
  },
  {
    template: writeTemplate,
    method: "put",
    request: {
      method: "PUT",
      path: putPath,
      authorization: bearer(writer),
      body,
    },
    storeRejects: true,
  },
  {
    template: writeTemplate,
    method: "put",
    request: {
      method: "PUT",
      path: putPath,
      authorization: bearer(writer),
      body,
    },
  },
  {
    template: listTemplate,
    method: "get",
    request: { method: "GET", path: listPath },
  },
  {
    template: listTemplate,
    method: "get",
    request: {
      method: "GET",
      path: listPath,
      authorization: bearer(tokenFor("nobody")),
    },
  },
  {
    template: listTemplate,
    method: "get",
    request: {
      method: "GET",
      path: listPath,
      authorization: bearer(outsider),
    },
  },
  {
    template: listTemplate,
    method: "get",
    request: {
      method: "GET",
      path: listPath,
      authorization: bearer(writer),
    },
  },
  {
    template: listTemplate,
    method: "get",
    request: {
      method: "GET",
      path: listPath,
      authorization: bearer(reader),
    },
  },
  {
    template: writeTemplate,
    method: "delete",
    request: {
      method: "DELETE",
      path: putPath,
      authorization: bearer(writer),
      ifMatch: "1",
    },
  },
  {
    template: writeTemplate,
    method: "delete",
    request: { method: "DELETE", path: putPath, authorization: bearer(writer) },
  },
  {
    template: writeTemplate,
    method: "delete",
    request: {
      method: "DELETE",
      path: putPath,
      authorization: bearer(writer),
      ifMatch: "2",
    },
  },
  {
    template: writeTemplate,
    method: "delete",
    request: {
      method: "DELETE",
      path: putPath,
      authorization: bearer(writer),
      ifMatch: "1",
    },
    storeRejects: true,
  },
  {
    template: writeTemplate,
    method: "delete",
    request: { method: "DELETE", path: putPath },
  },
  {
    template: writeTemplate,
    method: "delete",
    request: {
      method: "DELETE",
      path: putPath,
      authorization: bearer(outsider),
      ifMatch: "1",
    },
  },
  {
    template: writeTemplate,
    method: "delete",
    request: {
      method: "DELETE",
      path: putPath,
      authorization: bearer(reader),
      ifMatch: "1",
    },
  },
  {
    template: writeTemplate,
    method: "delete",
    request: {
      method: "DELETE",
      path: "/v1/suborgs/acme/secrets/Billing/api-key",
      authorization: bearer(writer),
      ifMatch: "1",
    },
  },
];

function dependencies(storeRejects = false): SecretsDependencies {
  const write = vi.fn(async () => {
    if (storeRejects) {
      throw new Error("the store is unreachable");
    }
    return { version: 1 };
  });
  const list = vi.fn(async () => [{ name: "billing/api-key", versions: [1] }]);
  const verifier = { verify: async (token: string) => callers.get(token) };
  return {
    verifier,
    store: {
      write,
      list,
      currentVersion: vi.fn(async () => {
        if (storeRejects) {
          throw new Error("the store is unreachable");
        }
        return 1;
      }),
      delete: vi.fn(async () => {
        if (storeRejects) {
          throw new Error("the store is unreachable");
        }
      }),
    },
    log: vi.fn(),
    flagOn: () => true,
    environment: "kore-nonprod",
    firstValue: { read: async () => held },
    restorableBackup: refusesEveryRestorableBackup,
  };
}

const held = Object.fromEntries(firstValueFacts.map((fact) => [fact, true]));

function responsesOf(
  document: Document,
  template: string,
  method: Method,
): string[] {
  const operation = document.paths[template]?.[method];
  if (operation === undefined) {
    throw new Error(
      `The document has no ${method} operation at ${template}. Add it to secrets-api.openapi.json.`,
    );
  }
  return Object.keys(operation.responses);
}

test("answers only the status codes that the secrets OpenAPI document states for each route", async () => {
  const document = JSON.parse(
    await readFile(
      new URL("./secrets-api.openapi.json", import.meta.url),
      "utf8",
    ),
  ) as Document;
  const undocumented: string[] = [];
  for (const { template, method, request, storeRejects } of scenarios) {
    const response = await handleSecretsRequest(
      request,
      dependencies(storeRejects),
    );
    if (
      !responsesOf(document, template, method).includes(String(response.status))
    ) {
      undocumented.push(`${request.method} ${template} ${response.status}`);
    }
  }
  expect(undocumented).toEqual([]);
});
