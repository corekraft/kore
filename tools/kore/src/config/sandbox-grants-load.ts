import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { featureEnabled } from "./features.js";
import { flagManifestPath, notApplicableReason } from "./flag-manifest.js";
import { committedEnvironment } from "./provider.js";
import type { SandboxGrant } from "./sandbox-grant.js";
import type { Environment, FlagManifest } from "./types.js";
import { loadYaml } from "./yaml-package.js";

const grantsFeature = "agent-runtime-grants";
const grantList = "apps/agent-runtime/src/main/resources/sandbox-grants.yaml";
const grantName = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;
const grantHost =
  /^[a-z0-9]([a-z0-9-]*[a-z0-9])?\.[a-z0-9]([a-z0-9-]*[a-z0-9])?\.svc$/;
const headerName = /^[A-Za-z0-9-]+$/;
const ipv4Address =
  /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])$/;
const serviceCidr =
  /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\/(?:3[0-2]|[12]?[0-9])$/;
const plainRoutePort = 443;

type Unusable = (problem: string, cause?: unknown) => Error;
type GrantEnvironment = Pick<
  Environment,
  "name" | "provider" | "features" | "k3d" | "cluster" | "sandboxGrantAddresses"
>;

function serviceCidrOf(environment: GrantEnvironment): string | undefined {
  return environment.k3d?.serviceCidr ?? environment.cluster?.serviceCidr;
}

function ipv4Number(address: string): number {
  return address
    .split(".")
    .reduce((sum, octet) => sum * 256 + Number(octet), 0);
}

function inServiceCidr(address: string, cidr: string): boolean {
  const [base = "", prefix = "0"] = cidr.split("/");
  const size = 2 ** (32 - Number(prefix));
  const start = Math.floor(ipv4Number(base) / size) * size;
  const value = ipv4Number(address);
  return value >= start && value < start + size;
}

function grantAddress(environment: GrantEnvironment, name: string): string {
  const where = `environment ${environment.name}`;
  const cidr = serviceCidrOf(environment);
  if (cidr === undefined || !serviceCidr.test(cidr)) {
    throw new Error(
      `${where} records no valid service CIDR, so kore cannot check the address of grant ${name}. To fix: set k3d.serviceCidr for a k3d environment or cluster.serviceCidr for a managed one, such as 10.96.0.0/12, or turn ${grantsFeature} off.`,
    );
  }
  const address = environment.sandboxGrantAddresses?.[name];
  if (address === undefined) {
    throw new Error(
      `${where} gives grant ${name} no address. To fix: set sandboxGrantAddresses.${name} in the environment file to the fixed IPv4 address of its Service, inside ${cidr}, or turn ${grantsFeature} off.`,
    );
  }
  if (!ipv4Address.test(address)) {
    throw new Error(
      `${where} holds the address "${address}" for grant ${name}. Write the fixed IPv4 address of the Service, such as 10.96.0.60.`,
    );
  }
  if (address.startsWith("127.") || address.startsWith("169.254.")) {
    throw new Error(
      `${where} holds the address "${address}" for grant ${name}, which is a loopback or link-local address. Write the fixed IPv4 address of the Service, inside ${cidr}.`,
    );
  }
  if (!inServiceCidr(address, cidr)) {
    throw new Error(
      `${where} holds the address "${address}" for grant ${name}, which lies outside the service CIDR ${cidr}. Write an address inside ${cidr}, the range that the Services of this cluster take.`,
    );
  }
  return address;
}

function isTcpPort(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 65535
  );
}

function parseGrant(
  unusable: Unusable,
  environment: GrantEnvironment,
  name: string,
  raw: unknown,
): SandboxGrant {
  if (!grantName.test(name)) {
    throw unusable(`holds the grant name "${name}"`);
  }
  const entry =
    typeof raw === "object" && raw !== null && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : undefined;
  if (entry === undefined) {
    throw unusable(`gives grant ${name} no entry`);
  }
  const host = entry.host;
  if (typeof host !== "string" || !grantHost.test(host)) {
    throw unusable(`holds the host "${String(host)}" in grant ${name}`);
  }
  const port = entry.port;
  if (!isTcpPort(port)) {
    throw unusable(`holds the port "${String(port)}" in grant ${name}`);
  }
  if (port === plainRoutePort) {
    throw unusable(
      `holds the port "${port}" in grant ${name}, which the plain route does not carry; write another port, such as 80`,
    );
  }
  const podPort = entry.podPort;
  if (!isTcpPort(podPort)) {
    throw unusable(`holds the pod port "${String(podPort)}" in grant ${name}`);
  }
  const header = entry.header;
  if (typeof header !== "string" || !headerName.test(header)) {
    throw unusable(`holds the header "${String(header)}" in grant ${name}`);
  }
  return {
    name,
    host,
    port,
    podPort,
    address: grantAddress(environment, name),
    header,
  };
}

async function readGrants(file: string, unusable: Unusable): Promise<string> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    throw unusable(`cannot be read (${String(error)})`, error);
  }
}

function refuseSharedHosts(file: string, grants: SandboxGrant[]): void {
  const namesByHost = new Map<string, string>();
  for (const { name, host } of grants) {
    const first = namesByHost.get(host);
    if (first !== undefined) {
      throw new Error(
        `${file} holds the host "${host}" in two grants, ${first} and ${name}. Give each host one grant, because the gateway routes each host to one address.`,
      );
    }
    namesByHost.set(host, name);
  }
}

function refuseNotApplicable(
  environment: GrantEnvironment,
  flags: FlagManifest,
): void {
  const applied = committedEnvironment(environment);
  const reason = notApplicableReason(flags, grantsFeature, applied);
  if (reason !== undefined) {
    throw new Error(
      `flag ${grantsFeature} is on in the ${environment.name} overlay but ${flagManifestPath} marks it not applicable to ${applied} (${reason}); keep it off there`,
    );
  }
}

export async function loadSandboxGrants(
  root: string,
  environment: GrantEnvironment,
  flags: FlagManifest,
): Promise<SandboxGrant[] | undefined> {
  if (!featureEnabled(environment, grantsFeature)) {
    return undefined;
  }
  refuseNotApplicable(environment, flags);
  const file = join(root, grantList);
  const unusable: Unusable = (problem, cause) =>
    new Error(
      `${file} ${problem}, and ${grantsFeature} is on, so kore does not know which grant hosts an agent sandbox may reach. To fix: write grants as a map of grant name to host, port, podPort and header, with the full Service name such as recording-api.kore-credential-provider.svc, or turn ${grantsFeature} off.`,
      { cause },
    );
  const text = await readGrants(file, unusable);
  const { parse } = await loadYaml(
    `Cannot read ${file}: the package yaml is not installed. Run npm ci in tools/kore, then run the command again.`,
  );
  let document: unknown;
  try {
    document = parse(text);
  } catch (error) {
    throw unusable(`is no YAML (${String(error)})`, error);
  }
  const entries =
    typeof document === "object" && document !== null
      ? (document as { grants?: unknown }).grants
      : undefined;
  if (
    typeof entries !== "object" ||
    entries === null ||
    Array.isArray(entries)
  ) {
    throw unusable("has no grants map");
  }
  const pairs = Object.entries(entries as Record<string, unknown>);
  if (pairs.length === 0) {
    throw unusable("names no grant");
  }
  const grants = pairs.map(([name, raw]) =>
    parseGrant(unusable, environment, name, raw),
  );
  refuseSharedHosts(file, grants);
  return grants;
}
