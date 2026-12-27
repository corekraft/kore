import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import { type Repository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";
import { withWatcherFlags } from "./backup-watcher-render-support.js";
import {
  copyFacts,
  vpsRepository,
} from "../contracts/secrets/backup-copy-support.js";

interface JsonSchema {
  type?: string;
  required?: string[];
  minItems?: number;
  enum?: string[];
  items?: JsonSchema;
  properties?: Record<string, JsonSchema>;
}

interface Document {
  apiVersion: string;
  kind: string;
  metadata: {
    name: string;
    namespace?: string;
    annotations?: Record<string, string>;
  };
}

interface CustomResourceDefinition extends Document {
  spec: {
    group: string;
    names: { kind: string; plural: string };
    scope: string;
    versions: Array<{
      name: string;
      served: boolean;
      storage: boolean;
      subresources?: Record<string, unknown>;
      schema: { openAPIV3Schema: JsonSchema };
    }>;
  };
}

function renderChart(repository: Repository, extra: string[] = []): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, component, [
      ...helmTemplateArgs(repository, component),
      ...extra,
    ]),
    { cwd: repository.root, encoding: "utf8" },
  );
}

function documentsOf(text: string): Document[] {
  if (text.trim() === "") {
    return [];
  }
  const json = execFileSync("yq", ["-o=json", "-I=0", "."], {
    input: text,
    encoding: "utf8",
  });
  return json
    .split("\n")
    .filter((line) => line.trim() !== "" && line !== "null")
    .map((line): Document => JSON.parse(line));
}

function extractCRD(text: string): CustomResourceDefinition | undefined {
  const document = documentsOf(text).find(
    (doc) => doc.kind === "CustomResourceDefinition",
  );
  return document as CustomResourceDefinition | undefined;
}

async function renderedCrd(): Promise<CustomResourceDefinition> {
  const crd = extractCRD(renderChart(await vpsRepository(true, copyFacts)));
  assert.ok(crd, "the render includes a CustomResourceDefinition");
  return crd;
}

function schemaOf(crd: CustomResourceDefinition): JsonSchema {
  const version = crd.spec.versions[0];
  assert.ok(version, "the CRD declares a version");
  return version.schema.openAPIV3Schema;
}

test("with database-backups on, the BackupRequest CustomResourceDefinition renders with name backuprequests.backup.kore.dev, group backup.kore.dev, kind BackupRequest and namespaced scope", async () => {
  const crd = await renderedCrd();
  expect(crd.metadata.name).toBe("backuprequests.backup.kore.dev");
  expect(crd.spec.group).toBe("backup.kore.dev");
  expect(crd.spec.names.kind).toBe("BackupRequest");
  expect(crd.spec.scope).toBe("Namespaced");
});

test("the BackupRequest CustomResourceDefinition serves version v1alpha1 and stores it", async () => {
  const crd = await renderedCrd();
  expect(crd.spec.versions).toHaveLength(1);
  expect(crd.spec.versions[0]?.name).toBe("v1alpha1");
  expect(crd.spec.versions[0]?.served).toBe(true);
  expect(crd.spec.versions[0]?.storage).toBe(true);
});

test("the BackupRequest CustomResourceDefinition enables the status subresource on v1alpha1", async () => {
  const crd = await renderedCrd();
  expect(crd.spec.versions[0]?.subresources).toEqual({ status: {} });
});

test("the BackupRequest schema requires a spec on each object", async () => {
  const schema = schemaOf(await renderedCrd());
  expect(schema.required).toContain("spec");
});

async function renderedCrdWithHook(
  hook: boolean | undefined,
): Promise<CustomResourceDefinition> {
  const crd = extractCRD(renderChart(await withWatcherFlags(true, hook)));
  assert.ok(crd, "the render includes a CustomResourceDefinition");
  return crd;
}

test("with backup-request-hook on, the BackupRequest spec requires nothing and keeps unknown fields, so the watcher sees and refuses a field that names a cluster", async () => {
  const spec = schemaOf(await renderedCrdWithHook(true)).properties?.spec as
    Record<string, unknown> | undefined;
  expect(spec?.["required"]).toBeUndefined();
  expect(spec?.["x-kubernetes-preserve-unknown-fields"]).toBe(true);
});

test("with backup-request-hook off, the BackupRequest spec renders unchanged: it requires clusters, a list of one or more strings", async () => {
  const spec = schemaOf(await renderedCrdWithHook(false)).properties?.spec;
  expect(spec).toEqual({
    type: "object",
    required: ["clusters"],
    properties: {
      clusters: { type: "array", minItems: 1, items: { type: "string" } },
    },
  });
});

test("with backup-request-hook off, the whole definition equals the render with the flag absent", async () => {
  expect(await renderedCrdWithHook(false)).toEqual(
    await renderedCrdWithHook(undefined),
  );
});

test("the BackupRequest schema limits status.phase to Started, Succeeded, Failed and Refused", async () => {
  const phase = schemaOf(await renderedCrd()).properties?.status?.properties
    ?.phase;
  expect(phase?.type).toBe("string");
  expect(phase?.enum).toEqual(["Started", "Succeeded", "Failed", "Refused"]);
});

test("the BackupRequest schema defines status.message as a string", async () => {
  const message = schemaOf(await renderedCrd()).properties?.status?.properties
    ?.message;
  expect(message?.type).toBe("string");
});

test("the BackupRequest schema defines status.jobUID as a string, so the server keeps the uid of the run", async () => {
  const jobUID = schemaOf(await renderedCrd()).properties?.status?.properties
    ?.jobUID;
  expect(jobUID?.type).toBe("string");
});

test("the BackupRequest CustomResourceDefinition carries the annotation sync-options with the value Prune=false,Delete=false", async () => {
  const crd = await renderedCrd();
  expect(crd.metadata.annotations).toEqual({
    "argocd.argoproj.io/sync-options": "Prune=false,Delete=false",
  });
});

test("with database-backups off, the BackupRequest CustomResourceDefinition does not render", async () => {
  const crd = extractCRD(renderChart(await vpsRepository(false)));
  expect(crd).toBeUndefined();
});

test("the platform-config chart renders exactly one CustomResourceDefinition when database-backups is on", async () => {
  const output = renderChart(await vpsRepository(true, copyFacts));
  const crds = documentsOf(output).filter(
    (doc) => doc.kind === "CustomResourceDefinition",
  );
  expect(crds).toHaveLength(1);
  const firstCrd = crds[0];
  assert.ok(firstCrd, "first CRD exists");
  expect(firstCrd.metadata.name).toBe("backuprequests.backup.kore.dev");
});
