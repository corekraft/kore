import { expect, test, vi } from "vitest";
import type { SchemaNode } from "./schema-subset.js";
import { specFileErrors } from "./app-record-rules.js";

vi.mock("./database-backup.js", () => ({
  databaseBackupErrors: vi.fn(() => []),
}));
vi.mock("./external-gateway-data.js", () => ({
  externalDataErrors: vi.fn(() => []),
}));

const file = "infra/environments/local/services/leads.json";

const xrdSpec: SchemaNode = {
  type: "object",
  required: ["organization", "environments"],
  properties: {
    organization: { type: "string" },
    environments: { type: "array", items: { type: "string" } },
    components: { type: "object" },
    slo: {
      type: "object",
      required: ["objective", "errorQuery", "totalQuery"],
      properties: {
        objective: {
          type: "number",
          description: "the target percentage, such as 99.9",
        },
        errorQuery: {
          type: "string",
          minLength: 1,
          description: "the PromQL query for the error series",
        },
        totalQuery: {
          type: "string",
          minLength: 1,
          description: "the PromQL query for the total series",
        },
      },
    },
  },
};

const sloOf = (overrides: Record<string, unknown> = {}) => ({
  objective: 99.9,
  errorQuery: 'sum(rate(http_requests_total{namespace="leads--local"}[5m]))',
  totalQuery: 'sum(rate(http_requests_total{namespace="leads--local"}[5m]))',
  ...overrides,
});

function spec(slo: unknown) {
  return {
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "Service",
    metadata: { name: "leads" },
    spec: {
      organization: "platform",
      environments: ["local"],
      components: { frontend: {} },
      ...(slo === undefined ? {} : { slo }),
    },
  };
}

function specErrors(manifest: unknown) {
  return specFileErrors({ file, stem: "leads", manifest, xrdSpec });
}

test("a spec file with a valid SLO has no errors", () => {
  expect(specErrors(spec(sloOf()))).toEqual([]);
});

test("a spec file with no SLO has no SLO errors", () => {
  expect(specErrors(spec(undefined))).toEqual([]);
});

test("a spec file whose SLO lacks its error query is refused, naming the field", () => {
  const slo = sloOf();
  delete (slo as Record<string, unknown>).errorQuery;
  expect(specErrors(spec(slo))).toEqual([
    `${file}: spec.slo.errorQuery is required (the PromQL query for the error series)`,
  ]);
});

test("an SLO objective written as text is refused, naming the field and the type it needs", () => {
  expect(specErrors(spec(sloOf({ objective: "99.9" })))).toEqual([
    `${file}: spec.slo.objective must be a number`,
  ]);
});

test("an SLO objective of 100 is refused, naming the range it must fall in", () => {
  expect(specErrors(spec(sloOf({ objective: 100 })))).toEqual([
    `${file}: spec.slo.objective must be a percentage above 0 and below 100 (such as 99.9); got 100`,
  ]);
});

test("an unknown field inside an SLO is refused, naming the fields that are allowed", () => {
  expect(specErrors(spec(sloOf({ window: "30d" })))).toEqual([
    `${file}: spec.slo.window is not a field of this record; the fields here are objective, errorQuery, totalQuery`,
  ]);
});
