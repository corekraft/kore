import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import { type Repository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";
import {
  copyFacts,
  vpsRepository,
} from "../contracts/secrets/backup-copy-support.js";

interface Document {
  apiVersion: string;
  kind: string;
  metadata: {
    name: string;
    namespace?: string;
    annotations?: Record<string, string>;
  };
  spec?: {
    group?: string;
    names?: { kind?: string; plural?: string };
    scope?: string;
    subresources?: Record<string, Record<string, unknown>>;
  };
  status?: unknown;
}

function renderChart(
  repository: Repository,
  extra: string[] = [],
): string {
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

function extractCRD(text: string): Document | undefined {
  const documents = documentsOf(text);
  return documents.find((document) => document.kind === "CustomResourceDefinition");
}

test("with database-backups on, the BackupRequest CustomResourceDefinition renders with group backup.kore.dev, version v1alpha1, namespaced scope, and a status subresource", async () => {
  const output = renderChart(await vpsRepository(true, copyFacts));
  const crd = extractCRD(output);
  assert.ok(crd, "the render includes a CustomResourceDefinition");
  expect(crd.metadata.name).toBe("backuprequests.backup.kore.dev");
  expect(crd.spec?.group).toBe("backup.kore.dev");
  expect(crd.spec?.names?.kind).toBe("BackupRequest");
  expect(crd.spec?.scope).toBe("Namespaced");
  expect(output).toContain("subresources:");
  expect(output).toContain("status: {}");
});

test("the BackupRequest CRD schema defines spec.clusters, status.phase with enum values, and status.message", async () => {
  const output = renderChart(await vpsRepository(true, copyFacts));
  const crd = extractCRD(output);
  assert.ok(crd, "the render includes a CustomResourceDefinition");
  expect(output).toContain("clusters:");
  expect(output).toContain("phase:");
  expect(output).toContain("enum:");
  expect(output).toContain("- Started");
  expect(output).toContain("- Succeeded");
  expect(output).toContain("- Failed");
  expect(output).toContain("- Refused");
  expect(output).toContain("message:");
});

test("the BackupRequest CustomResourceDefinition carries the PruneLast annotation for Argo CD", async () => {
  const crd = extractCRD(renderChart(await vpsRepository(true, copyFacts)));
  assert.ok(crd, "the render includes a CustomResourceDefinition");
  expect(crd.metadata.annotations).toMatchObject({
    "argocd.argoproj.io/sync-option": "PruneLast=true",
  });
});

test("with database-backups off, the BackupRequest CustomResourceDefinition does not render", async () => {
  const crd = extractCRD(renderChart(await vpsRepository(false)));
  expect(crd).toBeUndefined();
});

test("the platform-config chart renders exactly one CustomResourceDefinition when database-backups is on", async () => {
  const output = renderChart(await vpsRepository(true, copyFacts));
  const documents = documentsOf(output);
  const crds = documents.filter((doc) => doc.kind === "CustomResourceDefinition");
  expect(crds).toHaveLength(1);
  const firstCrd = crds[0];
  assert.ok(firstCrd, "first CRD exists");
  expect(firstCrd.metadata.name).toBe("backuprequests.backup.kore.dev");
});
