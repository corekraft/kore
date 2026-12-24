import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import {
  findRoot,
  loadRepository,
  releaseOwner,
} from "../../src/config/index.js";

const run = promisify(execFile);
const chart = "infra/charts/platform-substrate";
const setup = "agent-runtime-substrate-setup";
const principal = `system:serviceaccount:${setup}:substrate-setup`;
const service = "ghcr.io/corekraft/agent-runtime/service";
const image = `${service}@sha256:${"b".repeat(64)}`;
const listed = [
  `apiServer.bootstrapOwners={${principal}}`,
  `setup.image=${image}`,
];
const unlisted = [
  "apiServer.bootstrapOwners={kore-no-bootstrap-owner}",
  `setup.image=${image}`,
];

interface Container {
  image: string;
  command?: string[];
  args?: string[];
  resources?: { limits?: { memory?: string } };
  securityContext?: Record<string, unknown>;
}

interface Manifest {
  kind: string;
  metadata: { name: string; namespace?: string };
  rules?: unknown[];
  data?: Record<string, string>;
  automountServiceAccountToken?: boolean;
  spec?: {
    ingress?: { from: unknown[] }[];
    template?: {
      metadata: { labels: Record<string, string> };
      spec: {
        serviceAccountName: string;
        securityContext: Record<string, unknown>;
        initContainers: Container[];
        containers: Container[];
        volumes: { name: string; projected?: unknown }[];
      };
    };
  };
}

async function rendered(values: string[]): Promise<Manifest[]> {
  const { stdout } = await run("helm", [
    "template",
    "platform-substrate",
    join(await findRoot(), chart),
    "--namespace",
    "ate-system",
    ...values.flatMap((value) => ["--set", value]),
  ]);
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
}

const ofSetup = (manifests: Manifest[]) =>
  manifests
    .filter(({ metadata }) => metadata.name.startsWith("substrate-setup"))
    .map(({ kind, metadata }) => `${kind}/${metadata.name}`)
    .sort();

const admittedByApi = (manifests: Manifest[]) =>
  manifests.find(
    ({ kind, metadata }) =>
      kind === "NetworkPolicy" && metadata.name === "ate-api-server",
  )!.spec!.ingress![0]!.from;

const setupPods = {
  namespaceSelector: {
    matchLabels: { "kubernetes.io/metadata.name": setup },
  },
  podSelector: { matchLabels: { app: "substrate-setup" } },
};

async function job() {
  const manifests = await rendered(listed);
  return manifests.find(({ kind }) => kind === "Job" && true)!.spec!.template!;
}

test("renders no setup Job, no ServiceAccount, no right and no network rule while the list does not name the Job", async () => {
  const manifests = await rendered(unlisted);

  expect(ofSetup(manifests)).toEqual(["ConfigMap/substrate-setup"]);
  expect(JSON.stringify(admittedByApi(manifests))).not.toContain(setup);
});

test("renders the Job, its ServiceAccount, its one right and its network rule while the list names it", async () => {
  const manifests = await rendered(listed);
  const account = manifests.find(
    ({ kind }) => kind === "ServiceAccount" && true,
  );

  expect(ofSetup(manifests)).toEqual([
    "ClusterRole/substrate-setup",
    "ClusterRoleBinding/substrate-setup",
    "ConfigMap/substrate-setup",
    "ConfigMap/substrate-setup-script",
    "Job/substrate-setup",
    "ServiceAccount/substrate-setup",
  ]);
  expect(
    manifests.find(
      ({ kind, metadata }) =>
        kind === "ClusterRole" && metadata.name === "substrate-setup",
    )!.rules,
  ).toEqual([
    {
      apiGroups: ["certificates.k8s.io"],
      resources: ["clustertrustbundles"],
      verbs: ["list"],
    },
  ]);
  expect(account).toBeDefined();
  expect(admittedByApi(manifests)).toContainEqual(setupPods);
});

test("leaves Agent Substrate to kore in nonprod, so that Argo CD never rolls the workers", async () => {
  const { catalog, environment } = await loadRepository("nonprod");
  const parts = catalog.components.filter((component) =>
    component.chart?.startsWith("infra/charts/platform-substrate"),
  );

  expect(environment.features?.["platform-argocd-delivery"]).toBe(true);
  expect(parts.length).toBeGreaterThan(0);
  expect(parts.map((part) => releaseOwner(environment, part))).toEqual(
    parts.map(() => "kore"),
  );
});

test("labels the pod of the Job as the network rule and admission name it", async () => {
  const pod = await job();

  expect(pod.metadata.labels).toEqual({ app: "substrate-setup" });
  expect(pod.spec.serviceAccountName).toBe("substrate-setup");
});

test("gives the Job a token of the Substrate API that lives 10 minutes", async () => {
  const { volumes } = (await job()).spec;

  expect(volumes.filter((volume) => volume.projected)).toEqual([
    {
      name: "token",
      projected: {
        sources: [
          {
            serviceAccountToken: {
              audience: "api.ate-system.svc",
              expirationSeconds: 600,
              path: "token",
            },
          },
        ],
      },
    },
  ]);
});

test("takes kubectl-ate from the service image, and runs no container as root or without a memory limit", async () => {
  const { spec } = await job();
  const [copy] = spec.initContainers;

  expect([copy!.image, copy!.command]).toEqual([
    image,
    ["cp", "/app/bin/kubectl-ate", "/tools/kubectl-ate"],
  ]);
  expect(spec.securityContext).toMatchObject({
    runAsNonRoot: true,
    runAsUser: 65532,
  });
  for (const container of [...spec.initContainers, ...spec.containers]) {
    expect(container.resources?.limits?.memory).toMatch(/Mi$/);
    expect(container.securityContext).toEqual({
      allowPrivilegeEscalation: false,
      readOnlyRootFilesystem: true,
      capabilities: { drop: ["ALL"] },
    });
  }
});

test.each([
  ["names no image", ""],
  ["names the service image with a tag only", `${service}:latest`],
  [
    "names another repository",
    `ghcr.io/corekraft/other@sha256:${"b".repeat(64)}`,
  ],
])(
  "refuses a list that names the Job while git %s, and says what to set",
  async (_, ref) => {
    await expect(rendered([listed[0]!, `setup.image=${ref}`])).rejects.toThrow(
      `apiServer.bootstrapOwners names the setup Job, and setup.image is "${ref}". Set setup.image to ${service}@sha256:<digest>, or name the repository of its mirror in setup.mirror.`,
    );
  },
);
