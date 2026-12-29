import { execFile } from "node:child_process";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import {
  approvedImageList,
  findRoot,
  loadRepository,
} from "../../src/config/index.js";

const run = promisify(execFile);
const router = "atenet-router";
const allow = "--ingress-allowed-spiffe-ids=";
const checksum = "checksum/config";

interface Container {
  name: string;
  image: string;
  args?: string[];
  resources?: { requests?: unknown; limits?: unknown };
  securityContext?: {
    allowPrivilegeEscalation?: boolean;
    runAsNonRoot?: boolean;
    capabilities?: { drop?: string[] };
  };
}

interface Manifest {
  kind: string;
  metadata: { name: string };
  data?: Record<string, string>;
  spec?: {
    replicas?: number;
    template?: {
      metadata: { annotations?: Record<string, string> };
      spec: { containers: Container[] };
    };
  };
}

function documents(source: string): Manifest[] {
  return parseAllDocuments(source)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
}

const id = ({ kind, metadata }: Manifest) => `${kind}/${metadata.name}`;

const byId = (manifests: Manifest[]) =>
  [...manifests].sort((a, b) => id(a).localeCompare(id(b)));

async function chart(): Promise<string> {
  return join(await findRoot(), "infra/charts/platform-substrate");
}

async function rendered(
  namespace = "agent-runtime",
  directory?: string,
): Promise<Manifest[]> {
  const { stdout } = await run("helm", [
    "template",
    "kore-agent-substrate",
    directory ?? (await chart()),
    "--namespace",
    "ate-system",
    "--set-literal",
    `caller.namespace=${namespace}`,
  ]);
  return documents(stdout);
}

async function upstream(): Promise<Manifest[]> {
  return documents(
    await readFile(
      join(await chart(), "upstream/manifests/ate-install/atenet-router.yaml"),
      "utf8",
    ),
  );
}

async function deployment(namespace?: string): Promise<Manifest> {
  return (await rendered(namespace)).find(
    (manifest) => id(manifest) === `Deployment/${router}`,
  )!;
}

async function allowedCallers(namespace?: string): Promise<string[]> {
  const pod = (await deployment(namespace)).spec!.template!.spec;
  return pod.containers
    .flatMap(({ args }) => args ?? [])
    .filter((arg) => arg.startsWith(allow))
    .map((arg) => arg.slice(allow.length));
}

test("installs the service account, the service and the Envoy configuration of the router as upstream wrote them", async () => {
  const kinds = ["ServiceAccount", "Service", "ConfigMap"];
  const expected = (await upstream()).filter(({ kind }) =>
    kinds.includes(kind),
  );
  expect(expected.map(id)).toEqual([
    `ServiceAccount/${router}`,
    `ConfigMap/${router}-envoy-config`,
    `Service/${router}`,
  ]);
  const names = expected.map(id);
  expect(byId((await rendered()).filter((m) => names.includes(id(m))))).toEqual(
    byId(expected),
  );
});

test("runs each container of the router from an approved image pinned by digest, with equal memory request and limit and a CPU limit", async () => {
  const approved = approvedImageList(await loadRepository("local")).map(
    (entry) => entry.image,
  );
  const { containers } = (await deployment()).spec!.template!.spec;
  expect(
    containers.map(({ name, image, resources }) => ({
      name,
      image: image.replace(/@sha256:[0-9a-f]{64}$/, "@sha256"),
      resources,
    })),
  ).toEqual([
    {
      name: router,
      image: "ghcr.io/agent-substrate/substrate/atenet:v1.1.0@sha256",
      resources: {
        requests: { cpu: "100m", memory: "256Mi" },
        limits: { cpu: "500m", memory: "256Mi" },
      },
    },
    {
      name: "envoy",
      image: "ghcr.io/agent-substrate/substrate/envoy-dataplane:v1.1.0@sha256",
      resources: {
        requests: { cpu: "100m", memory: "512Mi" },
        limits: { cpu: "1", memory: "512Mi" },
      },
    },
  ]);
  for (const { image } of containers) {
    expect(approved).toContain(image);
  }
});

test("runs each container of the router as a user that is not root, with no capability and no escalation", async () => {
  const { containers } = (await deployment()).spec!.template!.spec;
  expect(
    containers.map(({ name, securityContext }) => ({
      name,
      escalation: securityContext!.allowPrivilegeEscalation,
      nonRoot: securityContext!.runAsNonRoot,
      dropped: securityContext!.capabilities!.drop,
    })),
  ).toEqual(
    [router, "envoy"].map((name) => ({
      name,
      escalation: false,
      nonRoot: true,
      dropped: ["ALL"],
    })),
  );
});

const stampOf = (manifests: Manifest[]) =>
  manifests.find((manifest) => id(manifest) === `Deployment/${router}`)!.spec!
    .template!.metadata.annotations![checksum];

const envoyConfigurationOf = (manifests: Manifest[]) =>
  manifests.find(
    (manifest) => id(manifest) === `ConfigMap/${router}-envoy-config`,
  )!.data!["envoy.yaml"];

test("restarts the router when the caller that it admits changes", async () => {
  const stamp = async (namespace?: string) =>
    stampOf(await rendered(namespace));
  expect(await stamp("agent-runtime--nonprod")).not.toBe(await stamp());
  expect(await stamp()).toBe(await stamp("agent-runtime"));
});

test("restarts the router when its Envoy configuration changes", async () => {
  const copy = await mkdtemp(join(tmpdir(), "substrate-router-"));
  try {
    await cp(await chart(), copy, { recursive: true });
    const file = join(
      copy,
      "upstream/manifests/ate-install/atenet-router.yaml",
    );
    const source = await readFile(file, "utf8");
    await writeFile(
      file,
      source.replace("connect_timeout: 0.25s", "connect_timeout: 0.5s"),
    );
    const before = await rendered();
    const after = await rendered("agent-runtime", copy);
    expect(envoyConfigurationOf(after)).not.toBe(envoyConfigurationOf(before));
    expect(stampOf(after)).not.toBe(stampOf(before));
  } finally {
    await rm(copy, { recursive: true, force: true });
  }
});

test("lets the router carry the calls of agent-runtime and of no other identity", async () => {
  expect(await allowedCallers()).toEqual([
    "spiffe://cluster.local/ns/agent-runtime/sa/agent-runtime",
  ]);
});

test("admits agent-runtime under the namespace that the environment delivers it into, and under no other", async () => {
  expect(await allowedCallers("agent-runtime--nonprod")).toEqual([
    "spiffe://cluster.local/ns/agent-runtime--nonprod/sa/agent-runtime",
  ]);
});

test.each(["*", "agent-runtime*", "a,spiffe://cluster.local/ns/b", ""])(
  "refuses the caller namespace %j, and says which name to give",
  async (namespace) => {
    await expect(rendered(namespace)).rejects.toThrow(
      `caller.namespace is "${namespace}". Give the one namespace that agent-runtime runs in, as a Kubernetes name: lower case letters, digits and hyphens.`,
    );
  },
);

test("changes in the upstream router only the replicas, the images, the memory and CPU resources, the allowed caller and the configuration checksum", async () => {
  const kept = (manifest: Manifest) => {
    const copy = structuredClone(manifest);
    delete copy.spec!.replicas;
    delete copy.spec!.template!.metadata.annotations![checksum];
    for (const container of copy.spec!.template!.spec.containers) {
      delete (container as Partial<Container>).image;
      delete container.resources;
      if (container.args) {
        container.args = container.args.filter((arg) => !arg.startsWith(allow));
      }
    }
    return copy;
  };
  const source = (await upstream()).find(({ kind }) => kind === "Deployment")!;
  source.spec!.template!.metadata.annotations![checksum] = "";
  expect(kept(await deployment())).toEqual(kept(source));
});

test("counts the component ready only when the router is available", async () => {
  const { catalog } = await loadRepository("local");
  const component = catalog.components.find(
    ({ name }) => name === "kore-agent-substrate",
  )!;
  expect(component.readiness).toContain(`deployment/${router}`);
});
