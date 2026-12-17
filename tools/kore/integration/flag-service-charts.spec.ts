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
    join(repository.root, `apps/flag-service/charts/workload/${name}`),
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

  assert.ok(report.applications.includes("flag-service"));
});
