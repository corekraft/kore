import { expect, test, vi } from "vitest";
import type { SchemaNode } from "./schema-subset.js";
import { specFileErrors } from "./app-record-rules.js";

vi.mock("./database-backup.js", () => ({
  databaseBackupErrors: vi.fn(() => []),
}));
vi.mock("./external-gateway-data.js", () => ({
  externalDataErrors: vi.fn(() => []),
}));

const file = "infra/environments/vps/services/undercurrent.json";
const compareOptions = "argocd.argoproj.io/compare-options";

const xrdSpec: SchemaNode = {
  type: "object",
  required: ["organization", "environments"],
  properties: {
    organization: { type: "string" },
    environments: { type: "array", items: { type: "string" } },
    components: { type: "object", minProperties: 1 },
  },
};

function recordWithAnnotations(annotations: Record<string, string>) {
  return {
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "Service",
    metadata: { name: "undercurrent", annotations },
    spec: {
      organization: "canary",
      environments: ["vps"],
      components: { frontend: {} },
    },
  };
}

function annotationErrors(annotations: Record<string, string>) {
  return specFileErrors({
    file,
    stem: "undercurrent",
    manifest: recordWithAnnotations(annotations),
    xrdSpec,
  });
}

test("a record whose Argo CD compare option is IgnoreExtraneous has no errors", () => {
  expect(annotationErrors({ [compareOptions]: "IgnoreExtraneous" })).toEqual(
    [],
  );
});

test("a record whose Argo CD compare option is another value is refused, naming the value allowed", () => {
  expect(annotationErrors({ [compareOptions]: "ServerSideDiff" })).toEqual([
    `${file}: metadata.annotations.${compareOptions} must be "IgnoreExtraneous"`,
  ]);
});

test("a record with an annotation other than the compare option is refused, naming the key and the one allowed", () => {
  expect(annotationErrors({ owner: "me" })).toEqual([
    `${file}: metadata.annotations.owner is not a field of this record; the fields here are ${compareOptions}`,
  ]);
});
