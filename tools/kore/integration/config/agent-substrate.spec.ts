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
    {
      id: "Deployment/podcertificate-controller/controller",
      memory: "128Mi",
    },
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
    { id: "StatefulSet/ate-golden-store/ate-golden-store", memory: "512Mi" },
    {
      id: "StatefulSet/ate-golden-store/ate-golden-store-forwarder",
      memory: "192Mi",
    },
  ]);
});

test("each image of Agent Substrate is an approved image pinned by digest, of release v1.1.0 or the object store", async () => {
  const approved = approvedImageList(await loadRepository("local")).map(
    (entry) => entry.image,
  );
  const images = (await containers()).map(({ image }) => image);
  expect(images.length).toBeGreaterThan(0);
  for (const image of images) {
    expect(image).toMatch(
      /^(ghcr\.io\/agent-substrate\/substrate\/[a-z-]+:v1\.1\.0|chrislusf\/seaweedfs:4\.58)@sha256:[0-9a-f]{64}$/,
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
      "images.atenet",
      "images.envoy-dataplane",
      "images.objectstore-plugin",
      "images.seaweedfs",
    ].flatMap((key) => ["--set", `${key}.repository=mirror.test/a`]),
  );
  expect(mirrored.map(({ image }) => image)).toEqual(
    (await containers()).map(({ image }) =>
      image.replace(/^[^:]+/, "mirror.test/a"),
    ),
  );
});

test("no environment turns Agent Substrate on", async () => {
  const names = await environments();
  expect(names).toEqual(["local", "managed-example", "nonprod", "prod", "vps"]);
  const components = (await parts()).map(({ name }) => name);
  expect(components).toEqual([
    "kore-agent-substrate-signer",
    "kore-agent-substrate-crds",
    "kore-agent-substrate",
  ]);
  for (const name of names) {
    const repository = await loadRepository(name);
    expect(repository.environment.features?.[flag], name).toBe(false);
    const enabled = enabledComponents(repository).map((c) => c.name);
    expect(
      enabled.filter((c) => components.includes(c)),
      name,
    ).toEqual([]);
  }
});

test.each(["local", "managed-example", "nonprod", "prod", "vps"])(
  "refuses the flag turned on in %s, and names the Secrets that nothing creates",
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
      `flag ${flag} is on in the ${name} overlay but infra/catalog/flags.yaml marks it not applicable to ${name} (nothing creates the Secrets service-dns-ca-pool, pod-identity-ca-pool and postgres-ca-pool that the signer mounts, or the Secrets actor-id-jwt-pool, actor-id-ca-pool and ate-golden-store and the database postgres.ate-system.svc that ate-api-server and the store of the golden snapshots need; the change that supplies the last of them removes this mark); keep it off there`,
    );
  },
);
