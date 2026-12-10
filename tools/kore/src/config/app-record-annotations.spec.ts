import { expect, test, vi } from "vitest";
import type { SchemaNode } from "./schema-subset.js";
import { specFileErrors } from "./app-record-rules.js";

vi.mock("./database-backup.js", () => ({
  databaseBackupErrors: vi.fn(() => []),
}));
vi.mock("./external-gateway-data.js", () => ({
  externalDataErrors: vi.fn(() => []),
}));

const file = "infra/environments/vps/services/leads.json";

const xrdSpec: SchemaNode = {
  type: "object",
  required: ["organization", "environments"],
  properties: {
    organization: { type: "string", enum: ["platform"] },
    environments: { type: "array", items: { type: "string" } },
    components: { type: "object" },
  },
};

function spec(annotations: Record<string, unknown>) {
  return {
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "Service",
    metadata: { name: "leads", annotations },
    spec: {
      organization: "platform",
      environments: ["vps"],
      components: { frontend: {} },
    },
  };
}

function specErrors(manifest: unknown) {
  return specFileErrors({ file, stem: "leads", manifest, xrdSpec });
}

test("a spec file may carry the Argo CD compare option IgnoreExtraneous", () => {
  expect(
    specErrors(
      spec({ "argocd.argoproj.io/compare-options": "IgnoreExtraneous" }),
    ),
  ).toEqual([]);
});

test("a spec file with a different annotation is refused, naming the key and the allowed one", () => {
  expect(specErrors(spec({ owner: "me" }))).toEqual([
    `${file}: metadata.annotations.owner is not a field of this record; the fields here are argocd.argoproj.io/compare-options`,
  ]);
});
