import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import {
  approvedImageList,
  enabledComponents,
  findRoot,
  loadRepository,
  validateRepository,
} from "../../src/config/index.js";

const run = promisify(execFile);
const flag = "agent-substrate";

const records =
  "https://github.com/corekraft/kore/blob/main/docs/domains/agent-runtime/decisions";
const signingKeys = `The Agent Substrate signing keys that a Job makes in kore-nonprod are a recorded exception to secrets living only in the store (${records}/0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md)`;
const storeKeys = `The object store keys that a Job makes for Agent Substrate in kore-nonprod are a recorded exception to secrets living only in the store (${records}/0361-the-object-store-keys-that-a-job-makes-for-agent-substrate-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md)`;

interface Container {
  name: string;
  image: string;
  resources?: { limits?: { memory?: string } };
}

interface Manifest {
  kind: string;
  metadata: { name: string };
  spec?: {
    template?: {
      spec: { containers: Container[]; initContainers?: Container[] };
    };
  };
}

async function parts() {
  const { catalog } = await loadRepository("local");
  return catalog.components.filter((component) =>
    component.chart?.startsWith("infra/charts/platform-substrate"),
  );
}

async function containers(values: string[] = []) {
  const root = await findRoot();
  const rendered = await Promise.all(
    (await parts()).map(async ({ name, chart, namespace }) => {
      const { stdout } = await run("helm", [
        "template",
        name,
        join(root, chart!),
        "--namespace",
        namespace,
        ...values,
      ]);
      return parseAllDocuments(stdout).map((d) => d.toJS() as Manifest | null);
    }),
  );
  return rendered.flat().flatMap((manifest) => {
    const pod = manifest?.spec?.template?.spec;
    return [...(pod?.initContainers ?? []), ...(pod?.containers ?? [])].map(
      (container) => ({
        id: `${manifest!.kind}/${manifest!.metadata.name}/${container.name}`,
        image: container.image,
        memory: container.resources?.limits?.memory,
      }),
    );
  });
}

async function environments(): Promise<string[]> {
  const entries = await readdir(join(await findRoot(), "infra/environments"), {
    withFileTypes: true,
  });
  return entries
    .filter((entry) => entry.isDirectory() && entry.name !== "common")
    .map((entry) => entry.name)
    .sort();
}

test("each part of Agent Substrate has the memory limit that this list gives", async () => {
  expect(
    (await containers()).map(({ id, memory }) => ({ id, memory })),
  ).toEqual([
    { id: "Job/substrate-pools/pools", memory: "128Mi" },
    {
      id: "Deployment/podcertificate-controller/controller",
      memory: "128Mi",
    },
    { id: "DaemonSet/atelet/objectstore-plugin", memory: "512Mi" },
    { id: "DaemonSet/atelet/atelet", memory: "512Mi" },
    { id: "Deployment/atenet-egress/node-address", memory: "512Mi" },
    { id: "Deployment/atenet-egress/envoy", memory: "512Mi" },
    { id: "Deployment/atenet-egress/ext-proc", memory: "256Mi" },
    { id: "Deployment/atenet-router/atenet-router", memory: "256Mi" },
    { id: "Deployment/atenet-router/envoy", memory: "512Mi" },
    {
      id: "Deployment/ate-api-server/objectstore-plugin",
      memory: "256Mi",
    },
    { id: "Deployment/ate-api-server/ate-api-server", memory: "512Mi" },
    { id: "Deployment/ate-controller/ate-controller", memory: "256Mi" },
    { id: "StatefulSet/postgres/tls-reloader", memory: "32Mi" },
    { id: "StatefulSet/postgres/postgres", memory: "512Mi" },
    { id: "StatefulSet/ate-golden-store/ate-golden-store", memory: "512Mi" },
    {
      id: "StatefulSet/ate-golden-store/ate-golden-store-forwarder",
      memory: "192Mi",
    },
  ]);
});

test("each image of Agent Substrate is an approved image pinned by digest: release v1.1.0, the object store, the database, and the Node runtime of the pool Job", async () => {
  const approved = approvedImageList(await loadRepository("local")).map(
    (entry) => entry.image,
  );
  const images = (await containers()).map(({ image }) => image);
  expect(images.length).toBeGreaterThan(0);
  for (const image of images) {
    expect(image).toMatch(
      /^(ghcr\.io\/agent-substrate\/substrate\/[a-z-]+:v1\.1\.0|chrislusf\/seaweedfs:4\.58|postgres:18-alpine|gcr\.io\/distroless\/nodejs26-debian13:nonroot)@sha256:[0-9a-f]{64}$/,
    );
    expect(approved).toContain(image);
  }
});

test("an environment can point each image at its mirror with no chart change", async () => {
  const mirrored = await containers(
    [
      "image",
      "images.ateapi",
      "images.atecontroller",
      "images.atelet",
      "images.atenet",
      "images.envoy-dataplane",
      "images.objectstore-plugin",
      "images.seaweedfs",
      "images.postgres",
    ].flatMap((key) => ["--set", `${key}.repository=mirror.test/a`]),
  );
  expect(mirrored.map(({ image }) => image)).toEqual(
    (await containers()).map(({ image }) =>
      image.replace(/^[^:]+/, "mirror.test/a"),
    ),
  );
});

test("the signer is installed only after the Job that makes its pools", async () => {
  const signer = (await parts()).find(
    ({ name }) => name === "kore-agent-substrate-signer",
  );
  expect(signer?.dependencies).toEqual(["kore-agent-substrate-pools"]);
});

test("each component in ate-system is installed only after the Job whose chart makes that namespace", async () => {
  const { catalog } = await loadRepository("local");
  const byName = new Map(catalog.components.map((c) => [c.name, c]));
  const needs = (name: string): string[] =>
    (byName.get(name)?.dependencies ?? []).flatMap((d) => [d, ...needs(d)]);
  const inNamespace = catalog.components
    .filter(({ namespace }) => namespace === "ate-system")
    .map(({ name }) => name);
  expect(inNamespace.length).toBeGreaterThan(0);
  expect(
    inNamespace.filter(
      (name) => !needs(name).includes("kore-agent-substrate-pools"),
    ),
  ).toEqual([]);
});

test("only kore-nonprod turns Agent Substrate on", async () => {
  const names = await environments();
  expect(names).toEqual(["local", "managed-example", "nonprod", "prod", "vps"]);
  const components = (await parts()).map(({ name }) => name);
  expect(components).toEqual([
    "kore-agent-substrate-pools",
    "kore-agent-substrate-signer",
    "kore-agent-substrate-crds",
    "kore-agent-substrate",
  ]);
  for (const name of names) {
    const repository = await loadRepository(name);
    const on = name === "nonprod";
    expect(repository.environment.features?.[flag], name).toBe(on);
    const enabled = enabledComponents(repository).map((c) => c.name);
    expect(
      enabled.filter((c) => components.includes(c)).sort(),
      name,
    ).toEqual(on ? [...components].sort() : []);
  }
});

test.each(["managed-example", "prod", "vps"])(
  "refuses the flag turned on in %s, and names the exception that it lacks",
  async (name) => {
    const repository = await loadRepository(name);
    const on = {
      ...repository,
      environment: {
        ...repository.environment,
        features: { ...repository.environment.features, [flag]: true },
      },
    };
    await expect(validateRepository(on)).rejects.toThrow(
      `flag ${flag} is on in the ${name} overlay but infra/catalog/flags.yaml marks it not applicable to ${name} (this mark stays for each environment but kore-nonprod and the kore-local cluster, because the two records that permit their keys as secrets-store exceptions, ${signingKeys} and ${storeKeys}, cover only kore-nonprod and the kore-local cluster. Each record has a kore-local section. The start is in kore-local starts Agent Substrate and agent-runtime by itself (${records}/0446-kore-local-starts-agent-substrate-and-agent-runtime-by-itself.md)); keep it off there`,
    );
  },
);
