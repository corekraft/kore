import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const root = await findRoot();
const chart = join(root, "infra/charts/platform-apis");
const GRANT_STEP = "compose-backup-copy-grants";

type Manifest = Record<string, unknown>;

type ObjectMeta = {
  name: string;
  namespace?: string;
  annotations?: Record<string, string>;
};

type Step = { step: string; input: { inline: { template: string } } };

type Database = { name?: string; backup?: boolean };

function helm(args: string[]): string {
  return execFileSync("helm", args, { encoding: "utf8" });
}

function renderChart(...extra: string[]): string {
  return helm([
    "template",
    "kore-platform-apis",
    chart,
    "--set-string",
    "platformDomain=kore.internal",
    ...extra,
  ]);
}

function yamlDocuments(text: string): Manifest[] {
  if (text.trim() === "") {
    return [];
  }
  const json = execFileSync("yq", ["-o=json", "-I=0", "."], {
    input: text,
    encoding: "utf8",
  });
  return json
    .split("\n")
    .filter((line) => line.trim() !== "" && line.trim() !== "null")
    .map((line) => JSON.parse(line) as Manifest);
}

function metaOf(manifest: Manifest): ObjectMeta {
  return manifest.metadata as ObjectMeta;
}

function serviceComposition(rendered: string): Manifest {
  const composition = yamlDocuments(rendered).find(
    (document) =>
      document.kind === "Composition" &&
      metaOf(document)?.name === "service-local",
  );
  if (!composition) {
    throw new Error("the chart renders no service-local Composition");
  }
  return composition;
}

function pipelineOf(rendered: string): Step[] {
  return (serviceComposition(rendered).spec as { pipeline: Step[] }).pipeline;
}

function pipelineSteps(rendered: string): string[] {
  return pipelineOf(rendered).map((step) => step.step);
}

function grantStepTemplate(rendered: string): string {
  const step = pipelineOf(rendered).find((entry) => entry.step === GRANT_STEP);
  if (!step) {
    throw new Error(`the Service composition has no ${GRANT_STEP} step`);
  }
  return step.input.inline.template;
}

function renderGrantStepTemplate(
  template: string,
  service: string,
  environments: string[],
  databases?: Database[],
): Manifest[] {
  const dir = mkdtempSync(join(tmpdir(), "backup-copy-grants-"));
  try {
    mkdirSync(join(dir, "templates"));
    writeFileSync(
      join(dir, "Chart.yaml"),
      "apiVersion: v2\nname: backup-copy-grants\nversion: 0.0.0\n",
    );
    writeFileSync(
      join(dir, "templates", "grants.yaml"),
      `{{- with dict "observed" .Values.observed }}\n${template}\n{{- end }}\n`,
    );
    const values = join(dir, "values.json");
    writeFileSync(
      values,
      JSON.stringify({
        observed: {
          composite: {
            resource: {
              metadata: { name: service },
              spec: { environments, databases },
            },
          },
        },
      }),
    );
    return yamlDocuments(
      helm(["template", "backup-copy-grants", dir, "-f", values]),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function grantDocuments(documents: Manifest[]): Manifest[] {
  return documents.filter(
    (document) => document.kind === "Role" || document.kind === "RoleBinding",
  );
}

function kindOf(documents: Manifest[], kind: string): Manifest | undefined {
  const found = documents.filter((document) => document.kind === kind);
  expect(found).toHaveLength(1);
  return found[0];
}

const composition = (...extra: string[]) =>
  renderChart("--set", "features.database-backups=true", ...extra);

const oneDatabase: Database[] = [{ name: "leads-db", backup: true }];

test("with database-backups off, the Service composition has no backup copy grant step", () => {
  const rendered = renderChart("--set", "features.database-backups=false");
  expect(pipelineSteps(rendered)).not.toContain(GRANT_STEP);
});

const flagOffRenderOfMain =
  "a1254989c7968d2aecbe45481993533355d000656b19f941c6770d1063133507";

test("with database-backups off, the chart renders byte-identical to the render at main", () => {
  const rendered = renderChart("--set", "features.database-backups=false");
  expect(createHash("sha256").update(rendered).digest("hex")).toBe(
    flagOffRenderOfMain,
  );
});

test("with database-backups absent (default off), the Service composition has no backup copy grant step", () => {
  expect(pipelineSteps(renderChart())).not.toContain(GRANT_STEP);
});

test("with database-backups on, the Service composition has the backup copy grant step", () => {
  expect(pipelineSteps(composition())).toContain(GRANT_STEP);
});

test("renders a Role that grants only get on the backed-up database's backup Secret, in its claim namespace", () => {
  const documents = renderGrantStepTemplate(
    grantStepTemplate(composition()),
    "leads",
    ["vps"],
    oneDatabase,
  );
  expect(kindOf(documents, "Role")).toEqual({
    apiVersion: "rbac.authorization.k8s.io/v1",
    kind: "Role",
    metadata: {
      name: "leads-db-backup-copy",
      namespace: "leads--vps",
      annotations: {
        "gotemplating.fn.crossplane.io/composition-resource-name":
          "backup-copy-role-vps-leads-db",
      },
    },
    rules: [
      {
        apiGroups: [""],
        resources: ["secrets"],
        resourceNames: ["leads-db-backup"],
        verbs: ["get"],
      },
    ],
  });
});

test("renders a RoleBinding that binds the Role to the kore-backup-copy service account in kore-backup, in the claim namespace", () => {
  const documents = renderGrantStepTemplate(
    grantStepTemplate(composition()),
    "leads",
    ["vps"],
    oneDatabase,
  );
  expect(kindOf(documents, "RoleBinding")).toEqual({
    apiVersion: "rbac.authorization.k8s.io/v1",
    kind: "RoleBinding",
    metadata: {
      name: "leads-db-backup-copy",
      namespace: "leads--vps",
      annotations: {
        "gotemplating.fn.crossplane.io/composition-resource-name":
          "backup-copy-rolebinding-vps-leads-db",
      },
    },
    roleRef: {
      apiGroup: "rbac.authorization.k8s.io",
      kind: "Role",
      name: "leads-db-backup-copy",
    },
    subjects: [
      {
        kind: "ServiceAccount",
        name: "kore-backup-copy",
        namespace: "kore-backup",
      },
    ],
  });
});

test("for two backed-up databases in two environments, each Role and RoleBinding has its own name, namespace and annotation", () => {
  const documents = renderGrantStepTemplate(
    grantStepTemplate(composition()),
    "leads",
    ["vps", "prod"],
    [
      { name: "leads-db", backup: true },
      { name: "shop-db", backup: true },
    ],
  );
  const summaries = grantDocuments(documents).map((document) => {
    const metadata = metaOf(document);
    return [
      document.kind,
      metadata.namespace,
      metadata.name,
      metadata.annotations?.[
        "gotemplating.fn.crossplane.io/composition-resource-name"
      ],
    ].join(" ");
  });
  expect([...summaries].sort()).toEqual(
    [
      "Role leads--vps leads-db-backup-copy backup-copy-role-vps-leads-db",
      "RoleBinding leads--vps leads-db-backup-copy backup-copy-rolebinding-vps-leads-db",
      "Role leads--vps shop-db-backup-copy backup-copy-role-vps-shop-db",
      "RoleBinding leads--vps shop-db-backup-copy backup-copy-rolebinding-vps-shop-db",
      "Role leads--prod leads-db-backup-copy backup-copy-role-prod-leads-db",
      "RoleBinding leads--prod leads-db-backup-copy backup-copy-rolebinding-prod-leads-db",
      "Role leads--prod shop-db-backup-copy backup-copy-role-prod-shop-db",
      "RoleBinding leads--prod shop-db-backup-copy backup-copy-rolebinding-prod-shop-db",
    ].sort(),
  );
});

test("the grant objects grant no wildcard in any verb, resource, resource name or API group", () => {
  const documents = renderGrantStepTemplate(
    grantStepTemplate(composition()),
    "leads",
    ["vps", "prod"],
    [
      { name: "leads-db", backup: true },
      { name: "shop-db", backup: true },
    ],
  );
  expect(JSON.stringify(grantDocuments(documents))).not.toContain('"*"');
});

test("a database with backup set to false, or with no backup field, gets no Role and no RoleBinding", () => {
  const documents = renderGrantStepTemplate(
    grantStepTemplate(composition()),
    "leads",
    ["vps"],
    [{ name: "cache-db", backup: false }, { name: "search-db" }],
  );
  expect(grantDocuments(documents)).toEqual([]);
});

test("two backed-up databases with the same name are refused, and the message names the cause and the fix", () => {
  expect(() =>
    renderGrantStepTemplate(
      grantStepTemplate(composition()),
      "leads",
      ["vps"],
      [
        { name: "leads-db", backup: true },
        { name: "leads-db", backup: true },
      ],
    ),
  ).toThrow(
    /two backed-up databases are named "leads-db".*rename one of them in spec.databases/,
  );
});

test("with no databases list in the Service, the grant step renders nothing and does not fail", () => {
  const documents = renderGrantStepTemplate(
    grantStepTemplate(composition()),
    "leads",
    ["vps"],
  );
  expect(grantDocuments(documents)).toEqual([]);
});

test("a backed-up database with an empty name is refused, and the message names the cause", () => {
  expect(() =>
    renderGrantStepTemplate(
      grantStepTemplate(composition()),
      "leads",
      ["vps"],
      [{ name: "", backup: true }],
    ),
  ).toThrow(
    /a database with backup set to true has an empty name. Give every backed-up database in spec.databases a name/,
  );
});

test("with suborg-tenancy on, the grant step is skipped with the Namespace step it depends on", () => {
  expect(
    pipelineSteps(composition("--set", "features.suborg-tenancy=true")),
  ).not.toContain(GRANT_STEP);
});
