import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);

export const gateway = "atenet-egress";

export const approvedHosts = [
  "api.anthropic.com",
  "claude.ai",
  "platform.claude.com",
  "downloads.claude.ai",
];

export interface Container {
  name: string;
  image: string;
  command?: string[];
  args?: string[];
  env?: unknown[];
  resources?: unknown;
  volumeMounts?: { name: string }[];
  securityContext?: {
    allowPrivilegeEscalation?: boolean;
    runAsNonRoot?: boolean;
    capabilities?: { drop?: string[] };
  };
}

export interface Manifest {
  kind: string;
  metadata: { name: string; namespace?: string };
  data?: Record<string, string>;
  rules?: {
    resources?: string[];
    resourceNames?: string[];
    verbs: string[];
  }[];
  subjects?: { kind: string; name: string; namespace?: string }[];
  spec?: {
    replicas?: number;
    ingress?: unknown[];
    egress?: { to?: { ipBlock?: { except: string[] } }[] }[];
    template?: {
      metadata?: { annotations?: Record<string, string> };
      spec: {
        containers: Container[];
        initContainers?: Container[];
        volumes?: { name: string }[];
      };
    };
  };
}

export interface TypedFilter {
  name: string;
  typed_config: Record<string, unknown>;
}

export interface FilterChain {
  name: string;
  filters: TypedFilter[];
  transport_socket?: unknown;
}

export interface Listener {
  name: string;
  filter_chains: FilterChain[];
  filter_chain_matcher?: unknown;
  access_log?: unknown;
  listener_filters?: TypedFilter[];
}

export interface Cluster {
  name: string;
  type?: string;
  load_assignment?: { endpoints?: unknown[] };
  cluster_type?: { typed_config: Record<string, unknown> };
}

export interface Envoy {
  static_resources: { listeners: Listener[]; clusters: Cluster[] };
}

export function documents(source: string): Manifest[] {
  return parseAllDocuments(source)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
}

export const id = ({ kind, metadata }: Manifest) => `${kind}/${metadata.name}`;

export async function chart(): Promise<string> {
  return join(await findRoot(), "infra/charts/platform-substrate");
}

export function hostList(hosts: unknown): string[] {
  return ["--set-json", `egress.hosts=${JSON.stringify(hosts)}`];
}

export async function renderText(values: string[] = []): Promise<string> {
  const { stdout } = await run("helm", [
    "template",
    "kore-agent-substrate",
    await chart(),
    "--namespace",
    "ate-system",
    "--set",
    "caller.namespace=agent-runtime",
    ...values,
  ]);
  return stdout;
}

export async function rendered(values: string[] = []): Promise<Manifest[]> {
  return documents(await renderText(values));
}

export async function upstream(): Promise<Manifest[]> {
  return documents(
    await readFile(
      join(await chart(), "upstream/manifests/ate-install/atenet-egress.yaml"),
      "utf8",
    ),
  );
}

export async function object(
  name: string,
  values: string[] = [],
): Promise<Manifest> {
  return (await rendered(values)).find((manifest) => id(manifest) === name)!;
}

export function containerName(): string {
  return `agent-substrate-envoy-${randomUUID()}`;
}

export function createArguments(
  image: string,
  config: string,
  name: string,
): string[] {
  return [
    "create",
    "--network",
    "none",
    "--name",
    name,
    image,
    "--mode",
    "validate",
    "--config-yaml",
    config,
  ];
}

export function copyArguments(directory: string, name: string): string[] {
  return ["cp", `${directory}/.`, `${name}:/etc/envoy/`];
}

export function startArguments(name: string): string[] {
  return ["start", "-a", name];
}

export function removeArguments(name: string): string[] {
  return ["rm", "-f", name];
}

export async function writeEnvoyFiles(
  data: Record<string, string>,
): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "agent-substrate-envoy-"));
  await Promise.all(
    Object.entries(data).map(([name, content]) =>
      writeFile(join(directory, name), content),
    ),
  );
  return directory;
}

export async function envoyConfig(values: string[] = []): Promise<string> {
  const args = (await containers(values)).find(
    ({ name }) => name === "envoy",
  )!.args!;
  return args[args.indexOf("--config-yaml") + 1]!;
}

export async function envoy(values: string[] = []): Promise<Envoy> {
  return parseAllDocuments(
    await envoyConfig(values),
  )[0]!.toJS() as unknown as Envoy;
}

export async function tunnelled(values: string[] = []): Promise<Listener> {
  return (await envoy(values)).static_resources.listeners.find(
    ({ name }) => name === "mitm_listener",
  )!;
}

export async function connect(
  values: string[] = [],
): Promise<Record<string, unknown>> {
  const listener = (await envoy(values)).static_resources.listeners.find(
    ({ name }) => name === "egress",
  )!;
  return listener.filter_chains[0]!.filters[0]!.typed_config;
}

export async function containers(values: string[] = []): Promise<Container[]> {
  const pod = (await object(`Deployment/${gateway}`, values)).spec!.template!
    .spec;
  return [...(pod.initContainers ?? []), ...pod.containers];
}
