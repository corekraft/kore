import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { loadRepository } from "../src/config/index.js";
import { validatePortability } from "../src/diagnostics/index.js";
import { ProcessRunner } from "../src/runtime/index.js";

async function workloadFile(name: string): Promise<string> {
  const repository = await loadRepository("local");
  return readFile(
    join(repository.root, `apps/flagger/charts/workload/${name}`),
    "utf8",
  );
}

function documents(template: string, kind: string): string[] {
  return template
    .split(/^---$/m)
    .filter((part) => new RegExp(`^kind: ${kind}$`, "m").test(part));
}

test("the flag-service workload chart renders one deployment and one service for the app", async () => {
  const template = await workloadFile("templates/workloads.yaml");

  const deployments = documents(template, "Deployment");
  assert.equal(deployments.length, 1);
  assert.match(deployments[0] ?? "", /^ {2}name: flag-service$/m);
  assert.match(deployments[0] ?? "", /containerPort: 8080/);

  const services = documents(template, "Service");
  assert.equal(services.length, 1);
  assert.match(services[0] ?? "", /^ {2}name: flag-service$/m);
  assert.match(services[0] ?? "", /port: 8080, targetPort: http/);
});

test("the flag-service workload chart routes the api path and no other path through the gateway", async () => {
  const template = await workloadFile("templates/workloads.yaml");

  const routes = documents(template, "HTTPRoute");
  assert.equal(routes.length, 1);
  const paths = [
    ...(routes[0] ?? "").matchAll(/path: \{type: \w+, value: ([^}]+)\}/g),
  ].map((match) => match[1]);
  assert.deepEqual(paths, ["/api"]);
  assert.match(
    routes[0] ?? "",
    /backendRefs: \[\{name: flag-service, port: 8080\}\]/,
  );
});

test("the flag-service workload chart keeps the OFREP path off the gateway", async () => {
  const template = await workloadFile("templates/workloads.yaml");

  const route = documents(template, "HTTPRoute")[0] ?? "";
  assert.doesNotMatch(route, /ofrep/i);
});

test("the flag-service workload chart reads the subject key only through a secret reference", async () => {
  const template = await workloadFile("templates/workloads.yaml");
  const values = await workloadFile("values.yaml");

  const subjectKeyLines = template
    .split("\n")
    .filter((line) => line.includes("FLAG_SERVICE_SUBJECT_KEY"));
  assert.equal(subjectKeyLines.length, 1);
  assert.match(
    subjectKeyLines[0] ?? "",
    /valueFrom: \{secretKeyRef: \{name: \{\{ \.Values\.flagService\.subjectKeySecret\.name \}\}, key: \{\{ \.Values\.flagService\.subjectKeySecret\.key \}\}\}\}/,
  );
  assert.doesNotMatch(subjectKeyLines[0] ?? "", /\bvalue:/);
  assert.match(values, /subjectKeySecret: \{ name: flag-service-subject-key, key: FLAG_SERVICE_SUBJECT_KEY \}/);
});

test("the flag-service workload chart holds the hold gate closed by default", async () => {
  const template = await workloadFile("templates/workloads.yaml");
  const values = await workloadFile("values.yaml");

  assert.match(values, /holdGate: closed$/m);
  assert.match(
    template,
    /name: FLAG_SERVICE_HOLD_GATE, value: \{\{ \.Values\.flagService\.holdGate \| quote \}\}/,
  );
});

test("the flag-service workload chart probes the health endpoints the service exposes", async () => {
  const template = await workloadFile("templates/workloads.yaml");

  assert.match(template, /path: \/actuator\/health\/liveness, port: http/);
  assert.match(template, /path: \/actuator\/health\/readiness, port: http/);
});

test("the flag-service workload chart passes the portability check with real helm", async () => {
  const repository = await loadRepository("local");

  const report = await validatePortability(repository, new ProcessRunner());

  assert.ok(report.applications.includes("flagger"));
});

async function renderedWorkload(...extraArgs: string[]): Promise<string> {
  const repository = await loadRepository("local");
  const { stdout } = await new ProcessRunner().run(
    "helm",
    [
      "template",
      "flag-service",
      join(repository.root, "apps/flagger/charts/workload"),
      "--set",
      "platform.gateway.hostname=x",
      ...extraArgs,
    ],
    { capture: true },
  );
  return stdout;
}

function singleDocument(rendered: string, kind: string): string {
  const [document] = documents(rendered, kind);
  assert.ok(document, `the chart renders one ${kind}`);
  return document;
}

function secretEnvVariable(variable: string, secret: string, key: string): RegExp {
  return new RegExp(
    `- name: ${variable}\\n\\s+valueFrom:\\n\\s+secretKeyRef:\\n\\s+name: ${secret}\\n\\s+key: ${key}\\n`,
  );
}

function imageLine(template: string): string | undefined {
  return template
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.startsWith("image:"));
}

test("the migrate job and its service account are named flag-service-migrate", async () => {
  const template = await workloadFile("templates/migrate.yaml");

  for (const kind of ["ServiceAccount", "Job"]) {
    assert.match(singleDocument(template, kind), /^ {2}name: flag-service-migrate$/m);
  }
  assert.match(
    singleDocument(template, "Job"),
    /labels:\n {4}app\.kubernetes\.io\/name: flag-service-migrate\n {4}app\.kubernetes\.io\/part-of: flag-service$/m,
  );
});

test("the migrate job and its service account run as pre-install and pre-upgrade hooks", async () => {
  const template = await workloadFile("templates/migrate.yaml");

  for (const kind of ["ServiceAccount", "Job"]) {
    assert.match(
      singleDocument(template, kind),
      /"helm\.sh\/hook": pre-install,pre-upgrade$/m,
    );
  }
  assert.match(
    singleDocument(template, "ServiceAccount"),
    /"helm\.sh\/hook-weight": "-5"$/m,
  );
  assert.match(
    singleDocument(template, "Job"),
    /"helm\.sh\/hook-weight": "0"$/m,
  );
});

test("the migrate job is deleted once it succeeds", async () => {
  const template = await workloadFile("templates/migrate.yaml");

  for (const kind of ["ServiceAccount", "Job"]) {
    assert.match(
      singleDocument(template, kind),
      /"helm\.sh\/hook-delete-policy": before-hook-creation,hook-succeeded$/m,
    );
  }
});

test("the migrate job runs the same image expression as the app deployment", async () => {
  const deployment = await workloadFile("templates/workloads.yaml");
  const migrate = await workloadFile("templates/migrate.yaml");

  assert.ok(imageLine(deployment), "the deployment declares an image");
  assert.equal(imageLine(migrate), imageLine(deployment));
});

test("the migrate job runs the flyway main class from the default Jib layout", async () => {
  const migrate = await workloadFile("templates/migrate.yaml");

  assert.match(
    migrate,
    /command:\n {12}- "java"\n {12}- "-cp"\n {12}- "\/app\/resources:\/app\/classes:\/app\/libs\/\*"\n {12}- "dev\.kore\.flagger\.persistence\.MigrateKt"$/m,
  );
});

test("the migrate job reads the database password only through a secret reference", async () => {
  const job = singleDocument(await renderedWorkload(), "Job");

  assert.match(job, secretEnvVariable("PGPASSWORD", "flag-service-db-app", "password"));
  assert.doesNotMatch(job, /- name: PGPASSWORD\n\s+value:/);
});

test("the migrate job reads the connection fields only through the connection secret", async () => {
  const job = singleDocument(await renderedWorkload(), "Job");

  for (const [variable, key] of [
    ["PGHOST", "host"],
    ["PGPORT", "port"],
    ["PGDATABASE", "database"],
    ["PGUSER", "username"],
    ["PGSSLMODE", "sslmode"],
  ] as const) {
    assert.match(job, secretEnvVariable(variable, "flag-service-db-connection", key));
  }
  assert.doesNotMatch(job, /- name: PG\w+\n\s+value:/);
});

test("the migrate job adds no gateway route and no OFREP path to the chart", async () => {
  const migrate = await workloadFile("templates/migrate.yaml");
  const rendered = await renderedWorkload();

  assert.doesNotMatch(migrate, /HTTPRoute/);
  assert.equal(documents(rendered, "HTTPRoute").length, 1);
  assert.doesNotMatch(migrate, /ofrep/i);
  assert.doesNotMatch(rendered, /ofrep/i);
});

test("the workload values name the database secrets and the deadline the migrate job reads", async () => {
  const values = await workloadFile("values.yaml");

  assert.match(values, /connectionSecretName: flag-service-db-connection$/m);
  assert.match(values, /passwordSecret: \{ name: flag-service-db-app, key: password \}/);
  assert.match(values, /activeDeadlineSeconds: 600$/m);
});

test("the flag-service README names the database Secrets that the chart does not create", async () => {
  const repository = await loadRepository("local");
  const readme = await readFile(
    join(repository.root, "apps/flagger/README.md"),
    "utf8",
  );
  const section =
    readme.split(/^## /m).find((part) => part.startsWith("Database Secrets")) ??
    "";

  assert.match(section, /flag-service-db-connection/);
  assert.match(section, /flag-service-db-app/);
});

test("helm refuses a workload whose database connection secret name is empty", async () => {
  const repository = await loadRepository("local");

  await assert.rejects(
    new ProcessRunner().run(
      "helm",
      [
        "template",
        "flag-service",
        join(repository.root, "apps/flagger/charts/workload"),
        "--set",
        "platform.gateway.hostname=x",
        "--set",
        "database.connectionSecretName=",
      ],
      { capture: true },
    ),
    /connectionSecretName/,
  );
});

test("the flag-service workload renders with the metrics export switch off and holds no OTLP variable", async () => {
  const deployment = singleDocument(await renderedWorkload(), "Deployment");

  assert.doesNotMatch(deployment, /MANAGEMENT_OTLP/);
});

test("helm refuses a workload with the metrics export switch on and no OTLP endpoint", async () => {
  await assert.rejects(
    renderedWorkload("--set", "metrics.export.enabled=true"),
    /otlpEndpoint/,
  );
});

test("the flag-service workload sends its metrics to the OTLP endpoint value with the metrics path", async () => {
  const deployment = singleDocument(
    await renderedWorkload("--set", "metrics.export.enabled=true", "--set-string", "platform.otlpEndpoint=http://collector.example.test:4318"),
    "Deployment",
  );

  assert.match(deployment, /\{name: MANAGEMENT_OTLP_METRICS_EXPORT_ENABLED, value: "true"\}/);
  assert.match(deployment, /\{name: MANAGEMENT_OTLP_METRICS_EXPORT_URL, value: "http:\/\/collector\.example\.test:4318\/v1\/metrics"\}/);
});
