import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "vitest";
import { loadRepository } from "../src/config/index.js";
import { ProcessRunner } from "../src/runtime/index.js";

async function renderedWorkload(): Promise<string> {
  const repository = await loadRepository("local");
  const { stdout } = await new ProcessRunner().run(
    "helm",
    [
      "template",
      "grants-workload",
      join(repository.root, "apps/grants/charts/workload"),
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
  assert.ok(document, `the chart renders one ${kind}`);
  return document;
}

function secretEnvVariable(variable: string, secret: string, key: string): RegExp {
  return new RegExp(
    `- name: ${variable}\\n\\s+valueFrom:\\n\\s+secretKeyRef:\\n\\s+name: ${secret}\\n\\s+key: ${key}\\n`,
  );
}

test("the grants migrate job runs the persistence migration main class", async () => {
  const job = singleDocument(await renderedWorkload(), "Job");

  assert.match(job, /- "dev\.kore\.grants\.persistence\.MigrateKt"\n/);
});

test("the grants migrate job reads the database password only from the grants-db-app secret", async () => {
  const job = singleDocument(await renderedWorkload(), "Job");

  assert.match(job, secretEnvVariable("PGPASSWORD", "grants-db-app", "password"));
  assert.doesNotMatch(job, /- name: PGPASSWORD\n\s+value:/);
});

test("the grants deployment mounts an empty directory at the temporary folder", async () => {
  const deployment = singleDocument(await renderedWorkload(), "Deployment");

  assert.match(deployment, /volumeMounts: \[\{name: tmp, mountPath: \/tmp\}\]/);
  assert.match(deployment, /volumes: \[\{name: tmp, emptyDir: \{\}\}\]/);
});

test("the grants deployment reads the datasource URL only from the grants-db-app secret", async () => {
  const deployment = singleDocument(await renderedWorkload(), "Deployment");

  assert.match(
    deployment,
    secretEnvVariable("SPRING_DATASOURCE_URL", "grants-db-app", "jdbc-uri"),
  );
});
