import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;

async function recordDatabases(): Promise<unknown[]> {
  const root = await findRoot();
  const manifest = JSON.parse(
    await readFile(join(root, "infra/services/flag-service.yaml"), "utf8"),
  ) as { spec: { databases: unknown[] } };
  return manifest.spec.databases;
}

async function renderBffOnly(): Promise<string[]> {
  const root = await findRoot();
  const databases = JSON.stringify(await recordDatabases());
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    "--set",
    "service=flag-service",
    "--set",
    `bff.image=${bff}`,
    "--set-json",
    `databases=${databases}`,
  ]);
  return stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));
}

const ofKind = (docs: string[], kind: string) =>
  docs.filter((doc) => new RegExp(`^kind: ${kind}$`, "m").test(doc));
const named = (docs: string[], kind: string, name: string) =>
  ofKind(docs, kind).find((doc) => doc.includes(`\n  name: ${name}\n`));

test("a BFF with no frontend renders the BFF Deployment and no frontend Deployment", async () => {
  const docs = await renderBffOnly();
  expect(named(docs, "Deployment", "flag-service-bff")).toBeDefined();
  expect(ofKind(docs, "Deployment")).toHaveLength(1);
  expect(named(docs, "Deployment", "flag-service-frontend")).toBeUndefined();
});

test("the flag service database claim renders as one PostgreSQLInstance named flag-service-db, at version 18, sized 1Gi, kept on retention and through a sync", async () => {
  const docs = await renderBffOnly();
  const claims = ofKind(docs, "PostgreSQLInstance");
  expect(claims).toHaveLength(1);
  const claim = named(docs, "PostgreSQLInstance", "flag-service-db")!;
  expect(claim).toContain("\n  storageSize: 1Gi\n");
  expect(claim).toContain("\n  compatibilityVersion: 18\n");
  expect(claim).toContain("\n  retentionPolicy: Retain\n");
  expect(claim).toContain(
    "    argocd.argoproj.io/sync-options: Prune=false,Delete=false\n",
  );
});
