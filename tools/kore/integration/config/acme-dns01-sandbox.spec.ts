import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  featureHelmArgs,
  loadRepository,
  platformHelmArgs,
  type Repository,
  suborgNames,
} from "../../src/config/index.js";

const run = promisify(execFile);
const flag = "acme-dns01";
const chartPath = "infra/charts/platform-certificate";
const runTime = { KORE_PLATFORM_DOMAIN: "example.com" };

function withoutInClusterCa(base: Repository): Record<string, boolean> {
  const features = { ...base.environment.features };
  if (features["in-cluster-ca"] === true) {
    features["in-cluster-ca"] = false;
  }
  return features;
}

async function withAcme(on: boolean): Promise<Repository> {
  const base = await loadRepository("vps");
  return {
    ...base,
    environment: {
      ...base.environment,
      features: { ...withoutInClusterCa(base), [flag]: on },
    },
  };
}

async function renderCertificate(
  repository: Repository,
  suborgs: readonly string[] = [],
): Promise<string> {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-local-tls",
  )!;
  const { stdout } = await run("helm", [
    "template",
    component.name,
    join(repository.root, chartPath),
    "--namespace",
    component.namespace,
    ...featureHelmArgs(repository.environment),
    ...platformHelmArgs(
      repository.environment,
      component.name,
      runTime,
      suborgs,
    ),
  ]);
  return stdout;
}

function certificates(rendered: string): string[] {
  return rendered
    .split(/^---$/m)
    .filter((document) => /^kind: Certificate$/m.test(document));
}

function dnsNames(document: string): string[] {
  return [...document.matchAll(/^\s+- "([^"]+)"$/gm)].map((m) => m[1]!);
}

function wildcards(rendered: string): string[][] {
  return certificates(rendered)
    .map(dnsNames)
    .filter((names) => names.some((name) => name.startsWith("*.")));
}

function suborg(name: string, sandbox?: boolean): Record<string, unknown> {
  return {
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "Organization",
    metadata: { name },
    spec: {
      tenant: "platform",
      parent: "platform",
      quota: {
        requests: { cpu: "2", memory: "4Gi" },
        pods: 10,
        storage: "20Gi",
      },
      ...(sandbox === undefined ? {} : { sandbox }),
    },
  };
}

async function namesOf(
  records: Record<string, Record<string, unknown>>,
  on: boolean,
): Promise<string[]> {
  const root = await mkdtemp(join(tmpdir(), "kore-acme-sandbox-"));
  try {
    const directory = join(root, "infra/environments/vps/organizations");
    await mkdir(directory, { recursive: true });
    for (const [name, manifest] of Object.entries(records)) {
      await writeFile(
        join(directory, `${name}.json`),
        JSON.stringify(manifest),
      );
    }
    const { environment, catalog } = await withAcme(on);
    return await suborgNames({
      root,
      environment,
      catalogNamespaces: catalog.components.map((c) => c.namespace),
      env: runTime,
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const mixed = { trial: suborg("trial", true), "team-b": suborg("team-b") };

test("with acme-dns01 on, a sandbox suborg gets no wildcard Certificate and a non-sandbox suborg keeps its own pair beside the platform pair", async () => {
  const names = await namesOf(mixed, true);
  assert.deepEqual(names, ["team-b"]);
  assert.deepEqual(
    wildcards(await renderCertificate(await withAcme(true), names)),
    [
      ["*.platform.example.com"],
      ["*.platform.internal.example.com"],
      ["*.team-b.example.com"],
      ["*.team-b.internal.example.com"],
    ],
  );
});

test("with acme-dns01 off, a sandbox record changes nothing: the render is byte-identical to the render without suborg names", async () => {
  const off = await withAcme(false);
  assert.equal(
    await renderCertificate(off, await namesOf(mixed, false)),
    await renderCertificate(off),
  );
});

test("with acme-dns01 on, a sandbox record changes nothing else: the render is byte-identical to the render with the non-sandbox suborgs alone", async () => {
  const on = await withAcme(true);
  assert.equal(
    await renderCertificate(on, await namesOf(mixed, true)),
    await renderCertificate(
      on,
      await namesOf({ "team-b": suborg("team-b") }, true),
    ),
  );
});

test("with acme-dns01 on and only a sandbox suborg, the render holds only the platform pair, no sandbox wildcard, and the issuers still render", async () => {
  const rendered = await renderCertificate(
    await withAcme(true),
    await namesOf({ trial: suborg("trial", true) }, true),
  );
  assert.deepEqual(wildcards(rendered), [
    ["*.platform.example.com"],
    ["*.platform.internal.example.com"],
  ]);
  assert.equal(rendered.split(/^kind: ClusterIssuer$/m).length - 1, 2);
});
