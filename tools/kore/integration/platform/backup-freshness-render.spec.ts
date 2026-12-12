import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot, type Repository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";
import {
  copyFacts,
  vpsRepository,
} from "../contracts/secrets/backup-copy-support.js";

const freshnessTemplate = "templates/backup-freshness.yaml";
const jobTemplate = "templates/backup-job.yaml";
const freshnessNamespace = "kore-backup-freshness";
const jobNamespace = "kore-backup";

interface Document {
  apiVersion: string;
  kind: string;
  metadata: { name: string; namespace?: string };
  rules?: unknown[];
  roleRef?: unknown;
  subjects?: unknown[];
  spec?: {
    jobTemplate: { spec: { template: { spec: Record<string, unknown> } } };
  };
}

function renderTemplate(
  repository: Repository,
  template?: string,
  extra: string[] = [],
): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  const only = template === undefined ? [] : ["--show-only", template];
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, component, [
      ...helmTemplateArgs(repository, component),
      ...only,
      ...extra,
    ]),
    { cwd: repository.root, encoding: "utf8" },
  );
}

function documentsOf(text: string): Document[] {
  const json = execFileSync("yq", ["-o=json", "-I=0", "."], {
    input: text,
    encoding: "utf8",
  });
  return json
    .split("\n")
    .filter((line) => line.trim() !== "" && line !== "null")
    .map((line): Document => JSON.parse(line));
}

function ofKind(documents: Document[], kind: string): Document {
  const found = documents.filter((document) => document.kind === kind);
  assert.equal(found.length, 1, `the render holds exactly one ${kind}`);
  return found[0]!;
}

test("with database-backups on, the freshness record's namespace, the daily job's ServiceAccount, and its Role and RoleBinding render as the golden flag-on render", async () => {
  const documents = documentsOf(
    renderTemplate(await vpsRepository(true, copyFacts), freshnessTemplate),
  );
  expect(documents).toEqual(
    JSON.parse(
      await readFile(
        join(
          await findRoot(),
          "tools/kore/integration/platform/backup-freshness-flag-on.json",
        ),
        "utf8",
      ),
    ),
  );
});

test("the Role grants get, create and update on ConfigMaps in the freshness namespace, and no right in kore-backup", async () => {
  const documents = documentsOf(
    renderTemplate(await vpsRepository(true, copyFacts), freshnessTemplate),
  );
  expect(ofKind(documents, "Role")).toMatchObject({
    metadata: { namespace: freshnessNamespace },
    rules: [
      {
        apiGroups: [""],
        resources: ["configmaps"],
        verbs: ["get", "create", "update"],
      },
    ],
  });
  expect(
    documents.filter(
      (document) =>
        (document.kind === "Role" || document.kind === "RoleBinding") &&
        document.metadata.namespace === jobNamespace,
    ),
  ).toEqual([]);
});

test("the RoleBinding gives the Role to the daily job's ServiceAccount in kore-backup, and to no other subject", async () => {
  const documents = documentsOf(
    renderTemplate(await vpsRepository(true, copyFacts), freshnessTemplate),
  );
  const binding = ofKind(documents, "RoleBinding");
  expect(binding.metadata.namespace).toBe(freshnessNamespace);
  expect(binding.roleRef).toEqual({
    apiGroup: "rbac.authorization.k8s.io",
    kind: "Role",
    name: ofKind(documents, "Role").metadata.name,
  });
  expect(binding.subjects).toEqual([
    {
      kind: "ServiceAccount",
      name: "kore-backup-daily",
      namespace: jobNamespace,
    },
  ]);
});

test("the daily job's pod runs under the ServiceAccount that the freshness RoleBinding names, and mounts its token to write the record", async () => {
  const repository = await vpsRepository(true, copyFacts);
  const [job] = documentsOf(renderTemplate(repository, jobTemplate));
  const [binding] = documentsOf(
    renderTemplate(repository, freshnessTemplate),
  ).filter((document) => document.kind === "RoleBinding");
  const subject = binding?.subjects?.[0] as { name: string };
  expect(job?.spec?.jobTemplate.spec.template.spec).toMatchObject({
    serviceAccountName: subject.name,
    automountServiceAccountToken: true,
  });
});

test("the daily job's ServiceAccount is created in kore-backup, where the job runs, and the freshness namespace is created by this chart", async () => {
  const documents = documentsOf(
    renderTemplate(await vpsRepository(true, copyFacts), freshnessTemplate),
  );
  expect(ofKind(documents, "ServiceAccount").metadata).toMatchObject({
    name: "kore-backup-daily",
    namespace: jobNamespace,
  });
  expect(ofKind(documents, "Namespace").metadata.name).toBe(freshnessNamespace);
});

test("with database-backups off, the whole chart names no freshness namespace and no daily job ServiceAccount", async () => {
  const text = renderTemplate(await vpsRepository(false, copyFacts));
  expect(text).not.toContain(freshnessNamespace);
  expect(text).not.toContain("kore-backup-daily-freshness");
});

test("with database-backups on and a blank backupJobs.freshnessNamespace, the render refuses, naming the value and its flag", async () => {
  await expect(
    (async () =>
      renderTemplate(await vpsRepository(true, copyFacts), freshnessTemplate, [
        "--set-string",
        "backupJobs.freshnessNamespace=",
      ]))(),
  ).rejects.toThrow(
    /backupJobs\.freshnessNamespace must be set in the platform-config values while database-backups is on/,
  );
});
