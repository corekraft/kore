import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import {
  approvedImageList,
  findRoot,
  loadRepository,
} from "../../src/config/index.js";

const run = promisify(execFile);
const namespace = "agent-runtime--nonprod";
const repository = "ghcr.io/corekraft/agent-runtime/agent-sandbox";
const image = `${repository}@sha256:${"a".repeat(64)}`;
const reader = `user:system:serviceaccount:agent-runtime-substrate-setup:agent-runtime-template-reader`;
const mebibyte = 1024 * 1024;

interface Manifest {
  kind: string;
  metadata: {
    name: string;
    namespace?: string;
    labels?: Record<string, string>;
    annotations?: Record<string, string>;
  };
  subjects?: { name: string }[];
  spec?: Record<string, unknown>;
  data?: Record<string, string>;
}

interface Template {
  metadata: { atespace: string; name: string };
  containers: Record<string, unknown>[];
  resources: { limits: { memoryBytes: number } };
}

async function rendered(...set: string[]): Promise<Manifest[]> {
  const chart = join(await findRoot(), "infra/charts/platform-substrate");
  const { stdout } = await run("helm", [
    "template",
    "platform-substrate",
    chart,
    "--namespace",
    "ate-system",
    ...[`caller.namespace=${namespace}`, ...set].flatMap((value) => [
      "--set",
      value,
    ]),
  ]);
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
}

const withImage = () => rendered(`sandbox.image=${image}`);

async function one(manifests: Promise<Manifest[]>, kind: string) {
  const found = (await manifests).filter((manifest) => manifest.kind === kind);
  expect(found.map(({ metadata }) => metadata.name)).toHaveLength(1);
  return found[0]!;
}

async function setupFile<T>(
  manifests: Promise<Manifest[]>,
  file: string,
): Promise<T | undefined> {
  const config = (await manifests).find(
    ({ kind, metadata }) =>
      kind === "ConfigMap" &&
      metadata.namespace === "agent-runtime-substrate-setup" &&
      metadata.name === "substrate-setup",
  );
  const source = config?.data?.[file];
  return source === undefined ? undefined : (parse(source) as T);
}

const template = async (manifests = withImage()) =>
  (await setupFile<Template>(manifests, "actor-template.json"))!;

test("makes one worker pool of the agent sandboxes from the pinned worker image", async () => {
  const pool = await one(withImage(), "WorkerPool");
  const workerImage = pool.spec!.workerImage as string;
  expect(pool.metadata).toEqual({
    name: "agent-runtime",
    namespace: "agent-sandbox-workers",
    labels: { workload: "agent-runtime" },
  });
  expect(pool.spec).toEqual({
    replicas: 1,
    workerImage,
    sandboxClasses: [{ name: "gvisor" }],
    template: {
      resources: {
        requests: { cpu: "500m", memory: "2304Mi" },
        limits: { cpu: "2", memory: "2304Mi" },
      },
    },
  });
  expect(
    approvedImageList(await loadRepository("local")).map(
      (entry) => entry.image,
    ),
  ).toContain(workerImage);
});

test("reports the component ready only when the Deployment of the worker pool is", async () => {
  const { metadata } = await one(rendered(), "WorkerPool");
  const { catalog } = await loadRepository("local");
  const component = catalog.components.find(
    ({ name }) => name === "kore-agent-substrate",
  )!;

  expect(component.readiness).toContain(
    `${metadata.namespace}:deployment/${metadata.name}`,
  );
});

test("gives the pool room for one sandbox, so that a golden build never runs beside a sandbox", async () => {
  const pool = await one(withImage(), "WorkerPool");
  const { resources } = pool.spec!.template as {
    resources: { limits: { memory: string } };
  };
  const reservedByTheWorker = 64 * mebibyte;
  const room =
    Number.parseInt(resources.limits.memory, 10) * mebibyte -
    reservedByTheWorker;
  const sandbox = (await template()).resources.limits.memoryBytes;
  expect(pool.spec!.replicas).toBe(1);
  expect(Math.floor(room / sandbox)).toBe(1);
});

test("gives the template the sandbox image by digest, as a user and a group that are not root, with no capability", async () => {
  const actor = await template();
  expect(actor).toEqual({
    metadata: { atespace: "agent-runtime", name: actor.metadata.name },
    workerSelector: { matchLabels: { workload: "agent-runtime" } },
    containers: [
      {
        name: "sandbox",
        image,
        securityContext: {
          runAsUser: 1000,
          runAsGroup: 1000,
          capabilities: { drop: ["ALL"] },
        },
      },
    ],
    resources: {
      limits: { cpuMillicores: 2000, memoryBytes: 2048 * mebibyte },
    },
    snapshotConfig: { preferredFidelity: "SNAPSHOT_FIDELITY_MEMORY" },
  });
});

test("puts no environment value and no volume in the template, because each viewer of an actor reads them", async () => {
  const actor = await template();
  expect(actor).not.toHaveProperty("volumes");
  for (const container of actor.containers) {
    expect(Object.keys(container).sort()).toEqual([
      "image",
      "name",
      "securityContext",
    ]);
  }
});

test("names the template after its content", async () => {
  const name = async (digit: string) =>
    (
      await template(
        rendered(`sandbox.image=${image.replace(/a{64}/, digit.repeat(64))}`),
      )
    ).metadata.name;
  expect(await name("a")).toMatch(/^sandbox-[0-9a-f]{12}$/);
  expect(await name("a")).toBe((await template()).metadata.name);
  expect(await name("b")).not.toBe(await name("a"));
});

test("lets agent-runtime of the delivery namespace edit, lets the egress gateway and the template reader view, and names nobody else", async () => {
  expect(await setupFile(rendered(), "access-policy.json")).toEqual({
    bindings: [
      {
        role: "editor",
        members: [`user:system:serviceaccount:${namespace}:agent-runtime`],
      },
      {
        role: "viewer",
        members: [
          "user:spiffe://cluster.local/ns/ate-system/sa/atenet-egress",
          reader,
        ],
      },
    ],
  });
});

test("makes the account that reads the template, with no token in a pod, no Secret and no right in Kubernetes", async () => {
  const account = {
    name: "agent-runtime-template-reader",
    namespace: "agent-runtime-substrate-setup",
  };
  const manifests = await rendered(
    `sandbox.image=${image}`,
    "apiServer.bootstrapOwners={system:serviceaccount:agent-runtime-substrate-setup:substrate-setup}",
    `setup.image=ghcr.io/corekraft/agent-runtime/service@sha256:${"b".repeat(64)}`,
  );
  const named = ({ metadata }: Manifest) => metadata.name === account.name;

  expect(manifests.filter(named)).toEqual([
    {
      apiVersion: "v1",
      kind: "ServiceAccount",
      metadata: account,
      automountServiceAccountToken: false,
    },
  ]);
  expect(
    manifests.flatMap(({ subjects }) => subjects ?? []),
  ).not.toContainEqual(expect.objectContaining({ name: account.name }));
  expect(
    manifests.filter(
      ({ metadata }) =>
        metadata.annotations?.["kubernetes.io/service-account.name"] ===
        account.name,
    ),
  ).toEqual([]);
});

test("renders no template while no sandbox image is named", async () => {
  expect(await setupFile(rendered(), "actor-template.json")).toBeUndefined();
});

const wanted = `Set sandbox.image to ${repository}@sha256:<digest>, or name the repository of its mirror in sandbox.mirror.`;

test.each([
  ["names no digest", `${repository}:latest`],
  [
    "is of another repository",
    `ghcr.io/corekraft/agent-runtime/other@sha256:${"a".repeat(64)}`,
  ],
  [
    "only ends like the sandbox repository",
    `mirror.test/${repository}@sha256:${"a".repeat(64)}`,
  ],
])("refuses a sandbox image that %s, and says what to set", async (_, ref) => {
  await expect(rendered(`sandbox.image=${ref}`)).rejects.toThrow(
    `sandbox.image is ${ref}. ${wanted}`,
  );
});

test("takes the sandbox image from the mirror that the environment names", async () => {
  const mirrored = image.replace(repository, "mirror.test/agent-sandbox");
  const actor = await template(
    rendered(
      `sandbox.image=${mirrored}`,
      "sandbox.mirror=mirror.test/agent-sandbox",
    ),
  );
  expect(actor.containers.map((container) => container.image)).toEqual([
    mirrored,
  ]);
});

test("lets an environment point the worker image at its mirror with no chart change", async () => {
  const workerImage = async (manifests: Promise<Manifest[]>) =>
    (await one(manifests, "WorkerPool")).spec!.workerImage as string;
  expect(
    await workerImage(
      rendered("images.ateworker-gvisor.repository=mirror.test/a"),
    ),
  ).toBe((await workerImage(rendered())).replace(/^[^:]+/, "mirror.test/a"));
});

test("names the atespace and the actor template in keys of their own, for the service to ask for", async () => {
  const manifests = withImage();
  const { metadata } = await template(manifests);

  expect(await setupFile(manifests, "atespace")).toBe("agent-runtime");
  expect(await setupFile(manifests, "actor-template-name")).toBe(metadata.name);
});

test("names the atespace and no actor template while no sandbox image is named", async () => {
  const manifests = rendered();

  expect(await setupFile(manifests, "atespace")).toBe("agent-runtime");
  expect(await setupFile(manifests, "actor-template-name")).toBeUndefined();
});
