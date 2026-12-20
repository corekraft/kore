import { expect, test } from "vitest";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { loadRepository } from "../src/config/index.js";
import { ProcessRunner } from "../src/runtime/index.js";

test("reference resources template evaluates database values with Helm delimiters", async () => {
  const repository = await loadRepository("local");
  const template = await readFile(
    join(
      repository.root,
      "apps/reference/charts/resources/templates/resources.yaml",
    ),
    "utf8",
  );

  expect(template).not.toContain("{ {");
  expect(template).toContain("{{ .Values.database.retentionPolicy | quote }}");
  expect(template).toContain(
    "compatibilityVersion: {{ .Values.database.compatibilityVersion }}",
  );
});

test("reference workload pins the non-root UID for Kubernetes runtime validation", async () => {
  const repository = await loadRepository("local");
  const template = await readFile(
    join(
      repository.root,
      "apps/reference/charts/workload/templates/workloads.yaml",
    ),
    "utf8",
  );

  expect(template).toContain("runAsUser: 1000");
  expect(template).toContain("runAsGroup: 1000");
});

async function referenceTemplate(name: string): Promise<string> {
  const repository = await loadRepository("local");
  return readFile(
    join(repository.root, `apps/reference/charts/workload/templates/${name}`),
    "utf8",
  );
}

test("reference workload injects the database password only through a secretKeyRef", async () => {
  const template = await referenceTemplate("workloads.yaml");

  expect(template).toMatch(
    /name: PGPASSWORD, valueFrom: \{secretKeyRef: \{name: \{\{ \$dbPassword\.name \}\}, key: \{\{ \$dbPassword\.key \}\}\}\}/,
  );
  expect(template).toContain(
    "name: PGSSLMODE, valueFrom: {secretKeyRef: {name: reference-db-connection, key: sslmode}}",
  );
  for (const line of template
    .split("\n")
    .filter((l) => l.includes("PGPASSWORD"))) {
    expect(line).not.toMatch(/\bvalue:/);
  }
});

test("reference migrations run as an idempotent pre-install and pre-upgrade hook Job using the app image", async () => {
  const template = await referenceTemplate("migrate.yaml");

  expect(template).toContain("kind: Job");
  expect(template).toContain('"helm.sh/hook": pre-install,pre-upgrade');
  expect(template).toContain("before-hook-creation");
  expect(template).toContain("src/migrate-main.ts");
  expect(template).toContain("PGPASSWORD");
  expect(template).toContain("secretKeyRef");
  expect(template).toContain("restartPolicy: Never");
  expect(template).toContain("activeDeadlineSeconds");
  expect(template).toContain("runAsUser: 1000");
  expect(template).toContain("readOnlyRootFilesystem: true");
  expect(template).toContain(
    "platform.kore.dev/service-account: reference-migrate",
  );
  expect(template).not.toMatch(/PGPASSWORD,\s*value:/);
});

test("reference frontend receives no database environment and no password", async () => {
  const template = await referenceTemplate("workloads.yaml");

  expect(template.match(/PGPASSWORD/g)).toHaveLength(1);
  const passwordAt = template.indexOf("PGPASSWORD");
  const guardAt = template.lastIndexOf(
    '{{- if eq $component "api" }}',
    passwordAt,
  );
  const guardEnd = template.indexOf("{{- end }}", passwordAt);
  expect(guardAt).toBeGreaterThanOrEqual(0);
  expect(guardEnd).toBeGreaterThan(passwordAt);
  expect(template.slice(guardAt, guardEnd)).toContain("PGHOST");
});

test("reference peer authentication is scoped to the app workloads", async () => {
  const template = await referenceTemplate("workloads.yaml");

  expect(template).toMatch(
    /kind: PeerAuthentication\nmetadata: \{name: strict\}\nspec:\n\s+selector: \{matchLabels: \{app\.kubernetes\.io\/part-of: reference\}\}\n\s+mtls: \{mode: STRICT\}/,
  );
});

test("reference migrate hook ServiceAccount is removed after the hook succeeds", async () => {
  const template = await referenceTemplate("migrate.yaml");
  const account = template.split("\n---\n")[0] ?? "";

  expect(account).toContain("kind: ServiceAccount");
  expect(account).toContain("before-hook-creation,hook-succeeded");
});

async function grantsWorkload(...extraArgs: string[]): Promise<string> {
  const repository = await loadRepository("local");
  const { stdout } = await new ProcessRunner().run(
    "helm",
    [
      "template",
      "grants",
      join(repository.root, "apps/grants/charts/workload"),
      ...extraArgs,
    ],
    { capture: true },
  );
  return stdout;
}

function documents(rendered: string, kind: string): string[] {
  return rendered
    .split(/^---$/m)
    .filter((part) => new RegExp(`^kind: ${kind}$`, "m").test(part));
}

function singleDocument(rendered: string, kind: string): string {
  const [document] = documents(rendered, kind);
  expect(document).toBeDefined();
  return document ?? "";
}

function environmentVariableNames(deployment: string): string[] {
  const environment = deployment.split(/^\s+env:$/m)[1] ?? "";
  return [...environment.matchAll(/^\s+- name: (\w+)$/gm)].map(
    (match) => match[1] ?? "",
  );
}

function secretEnvVariable(variable: string, secret: string, key: string): RegExp {
  return new RegExp(
    `- name: ${variable}\\n\\s+valueFrom:\\n\\s+secretKeyRef:\\n\\s+name: ${secret}\\n\\s+key: ${key}\\n`,
  );
}

test("the grants app container reads the database host, port, name and SSL mode only from the connection secret", async () => {
  const deployment = singleDocument(await grantsWorkload(), "Deployment");

  for (const [variable, key] of [
    ["PGHOST", "host"],
    ["PGPORT", "port"],
    ["PGDATABASE", "database"],
    ["PGSSLMODE", "sslmode"],
  ] as const) {
    expect(deployment).toMatch(secretEnvVariable(variable, "grants-db-connection", key));
  }
});

test("the grants app container lists the connection fields before the datasource variables that use them", async () => {
  const deployment = singleDocument(await grantsWorkload(), "Deployment");

  const names = environmentVariableNames(deployment);
  expect(names).toEqual([
    "PGHOST",
    "PGPORT",
    "PGDATABASE",
    "PGSSLMODE",
    "SPRING_DATASOURCE_URL",
    "SPRING_DATASOURCE_USERNAME",
    "SPRING_DATASOURCE_PASSWORD",
  ]);
});

test("the grants app container builds the JDBC URL from the connection fields", async () => {
  const deployment = singleDocument(await grantsWorkload(), "Deployment");

  expect(deployment).toContain(
    '- name: SPRING_DATASOURCE_URL\n              value: "jdbc:postgresql://$(PGHOST):$(PGPORT)/$(PGDATABASE)?sslmode=$(PGSSLMODE)"',
  );
});

test("the grants app container reads the datasource user only from the connection secret", async () => {
  const deployment = singleDocument(await grantsWorkload(), "Deployment");

  expect(deployment).toMatch(
    secretEnvVariable("SPRING_DATASOURCE_USERNAME", "grants-db-connection", "username"),
  );
});

test("the grants app container reads the datasource password only through the password secret", async () => {
  const deployment = singleDocument(await grantsWorkload(), "Deployment");

  expect(deployment).toMatch(
    secretEnvVariable("SPRING_DATASOURCE_PASSWORD", "grants-db-app", "password"),
  );
});

test("the grants app container holds no password value in any environment entry", async () => {
  const rendered = await grantsWorkload();
  const deployment = singleDocument(rendered, "Deployment");

  const passwordVariables = environmentVariableNames(deployment).filter((name) =>
    name.endsWith("PASSWORD"),
  );
  expect(passwordVariables).toEqual(["SPRING_DATASOURCE_PASSWORD"]);
  expect(deployment).not.toMatch(/- name: \w*PASSWORD\n\s+value:/);
  expect(rendered).not.toMatch(/^\s+value: .*password/im);
});

test("the grants app container names the connection secret and the password secret that its values give", async () => {
  const deployment = singleDocument(
    await grantsWorkload(
      "--set-string",
      "database.connectionSecretName=grants-db-other",
      "--set-string",
      "database.passwordSecret.name=grants-db-other-app",
    ),
    "Deployment",
  );

  expect(deployment).toMatch(secretEnvVariable("PGHOST", "grants-db-other", "host"));
  expect(deployment).toMatch(
    secretEnvVariable("SPRING_DATASOURCE_USERNAME", "grants-db-other", "username"),
  );
  expect(deployment).toMatch(
    secretEnvVariable("SPRING_DATASOURCE_PASSWORD", "grants-db-other-app", "password"),
  );
});
