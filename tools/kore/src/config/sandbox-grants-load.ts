import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { featureEnabled } from "./features.js";
import type { SandboxGrant } from "./sandbox-grant.js";
import type { Environment } from "./types.js";
import { loadYaml } from "./yaml-package.js";

const grantsFeature = "agent-runtime-grants";
const grantList = "apps/agent-runtime/src/main/resources/sandbox-grants.yaml";
const grantName = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;
const grantHost =
  /^[a-z0-9]([a-z0-9-]*[a-z0-9])?\.[a-z0-9]([a-z0-9-]*[a-z0-9])?\.svc$/;
const headerName = /^[A-Za-z0-9-]+$/;
const ipv4Address =
  /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])$/;

type Unusable = (problem: string, cause?: unknown) => Error;

function fixedAddress(unusable: Unusable, name: string, raw: unknown): string {
  if (typeof raw !== "string" || !ipv4Address.test(raw)) {
    throw unusable(`holds the address "${String(raw)}" in grant ${name}`);
  }
  if (raw.startsWith("127.") || raw.startsWith("169.254.")) {
    throw unusable(
      `holds the address "${raw}" in grant ${name}, which is a loopback or link-local address`,
    );
  }
  return raw;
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
  const podPort = entry.podPort;
  if (!isTcpPort(podPort)) {
    throw unusable(`holds the pod port "${String(podPort)}" in grant ${name}`);
  }
  const address = fixedAddress(unusable, name, entry.address);
  const header = entry.header;
  if (typeof header !== "string" || !headerName.test(header)) {
    throw unusable(`holds the header "${String(header)}" in grant ${name}`);
  }
  return { name, host, port, podPort, address, header };
}

async function readGrants(file: string, unusable: Unusable): Promise<string> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    throw unusable(`cannot be read (${String(error)})`, error);
  }
}

export async function loadSandboxGrants(
  root: string,
  environment: Pick<Environment, "features">,
): Promise<SandboxGrant[] | undefined> {
  if (!featureEnabled(environment, grantsFeature)) {
    return undefined;
  }
  const file = join(root, grantList);
  const unusable: Unusable = (problem, cause) =>
    new Error(
      `${file} ${problem}, and ${grantsFeature} is on, so kore does not know which grant hosts an agent sandbox may reach. To fix: write grants as a map of grant name to host, port, podPort, address and header, with the full Service name such as made-up-payments.kore-credential-provider.svc and the fixed IPv4 address of that Service, or turn ${grantsFeature} off.`,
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
  return pairs.map(([name, raw]) => parseGrant(unusable, name, raw));
}
