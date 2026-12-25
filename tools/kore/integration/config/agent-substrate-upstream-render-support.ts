import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const installs = "manifests/ate-install";
export const copies: Record<string, string[]> = {
  "platform-substrate": [
    "LICENSE",
    `${installs}/ate-api-server.yaml`,
    `${installs}/ate-controller.yaml`,
    `${installs}/ate-system-networkpolicies.yaml`,
    `${installs}/atelet.yaml`,
    `${installs}/atenet-egress.yaml`,
    `${installs}/atenet-router.yaml`,
    `${installs}/generated/role.yaml`,
    `${installs}/postgres/postgres.yaml`,
    `${installs}/sandboxconfig-gvisor.yaml`,
    `${installs}/sandboxconfig-validation.yaml`,
    "pkg/postgressetup/setup.sql",
  ],
  "platform-substrate-crds": [
    "LICENSE",
    `${installs}/generated/ate.dev_sandboxconfigs.yaml`,
    `${installs}/generated/ate.dev_workerpools.yaml`,
  ],
};

export interface Rule {
  apiGroups?: string[];
  resources?: string[];
  resourceNames?: string[];
  verbs: string[];
}

export interface Manifest {
  kind: string;
  metadata: { name: string; namespace?: string; finalizers?: string[] };
  rules?: Rule[];
  roleRef?: { kind: string; name: string };
  subjects?: { kind: string; name: string; namespace?: string }[];
  spec?: Record<string, unknown> & {
    ingress?: { from?: unknown[]; ports?: unknown[] }[];
  };
}

export async function chartPath(chart: string): Promise<string> {
  return join(await findRoot(), "infra/charts", chart);
}

export function documents(source: string): Manifest[] {
  return parseAllDocuments(source)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
}

export async function rendered(
  chart: string,
  values: string[] = [],
): Promise<Manifest[]> {
  const { stdout } = await run("helm", [
    "template",
    chart,
    await chartPath(chart),
    "--namespace",
    "ate-system",
    ...values.flatMap((value) => ["--set", value]),
  ]);
  return byName(documents(stdout));
}

export async function upstream(chart: string): Promise<Manifest[]> {
  const folder = join(await chartPath(chart), "upstream");
  const manifests = copies[chart]!.filter((path) => path.endsWith(".yaml"));
  const sources = await Promise.all(
    manifests.map((path) => readFile(join(folder, path), "utf8")),
  );
  return byName(sources.flatMap(documents));
}

export function byName(manifests: Manifest[]): Manifest[] {
  const key = ({ kind, metadata }: Manifest) =>
    `${kind}/${metadata.namespace}/${metadata.name}`;
  return [...manifests].sort((a, b) => key(a).localeCompare(key(b)));
}

export const workers = "agent-sandbox-workers";

export const testedElsewhere = [
  "ate-golden-store",
  "atenet-router",
  "atenet-egress",
  "postgres",
  "golden-digest",
  "agent-runtime-template-reader",
];

export const roleKinds = ["Role", "ClusterRole"];

export const rbacKinds = [...roleKinds, "RoleBinding", "ClusterRoleBinding"];

export const narrowed = ["ClusterRole/ate-controller", "ClusterRole/atelet"];

export const id = ({ kind, metadata }: Manifest) => `${kind}/${metadata.name}`;

interface PodTemplate {
  spec: {
    containers: { ports?: { name: string; containerPort: number }[] }[];
  };
}

interface ServiceSpec {
  clusterIP?: string;
  ports: { name: string; port: number; targetPort: number }[];
}

async function substrateDialPort(
  service: string,
  portName: string,
): Promise<number> {
  const found = (await upstream("platform-substrate")).find(
    ({ kind, metadata }) => kind === "Service" && metadata.name === service,
  );
  const spec = found?.spec as ServiceSpec | undefined;
  const named = spec?.ports.find((port) => port.name === portName);
  if (!named) {
    throw new Error(
      `The Service ${service} has no port named ${portName}. Check infra/charts/platform-substrate/upstream/manifests/ate-install.`,
    );
  }
  return spec?.clusterIP === "None" ? named.targetPort : named.port;
}

export function substrateRouterServicePort(): Promise<number> {
  return substrateDialPort("atenet-router", "https");
}

export function substrateApiDialPort(): Promise<number> {
  return substrateDialPort("api", "grpc");
}

export async function substrateRouterPodPort(): Promise<number> {
  const router = (await upstream("platform-substrate")).find(
    ({ kind, metadata }) =>
      kind === "Deployment" && metadata.name === "atenet-router",
  );
  const template = router?.spec?.["template"] as PodTemplate | undefined;
  const https = template?.spec.containers
    .flatMap((container) => container.ports ?? [])
    .find((port) => port.name === "https");
  if (!https) {
    throw new Error(
      "The Deployment atenet-router has no port named https. Check infra/charts/platform-substrate/upstream/manifests/ate-install/atenet-router.yaml.",
    );
  }
  return https.containerPort;
}
