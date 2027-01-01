import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { loadRepository, internalGateway } from "../src/config/index.js";
import { defaultPlatformDomain } from "../src/platform-domain.fixtures.js";
import {
  escapeRegExp,
  localPlatform,
  platformOf,
} from "./local-platform-support.js";

const here = dirname(fileURLToPath(import.meta.url));
const thisFolder = (file: string): boolean =>
  ["local-platform-names.spec.ts", "local-platform-support.ts"].includes(
    relative(here, file),
  );

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? sources(path) : [path];
  });
}

const hits = (file: string): string[] =>
  readFileSync(file, "utf8").match(
    /tcp\(8443\)|kore\\*\.local|\b8443\b|\b30500\b/g,
  ) ?? [];
const agentRuntimeGoldenFixture =
  "config/fixtures/agent-runtime-workload-default.golden.yaml";
const workerNetworkSpec = "config/agent-substrate-upstream-network-support.ts";
const substrateWorkerPortNotOurGateway = ["tcp(8443)", "tcp(8443)"];
const credentialProviderChartSpec = "config/credential-provider-chart.spec.ts";
const credentialProviderPortNotOurGateway = [
  "8443",
  "8443",
  "8443",
  "8443",
  "8443",
];

test("no integration spec hardcodes the platform domain, the gateway port or the registry port", () => {
  const offenders = sources(here)
    .filter(
      (file) =>
        !thisFolder(file) &&
        relative(here, file) !== agentRuntimeGoldenFixture &&
        relative(here, file) !== workerNetworkSpec &&
        relative(here, file) !== credentialProviderChartSpec,
    )
    .filter((file) => hits(file).length > 0)
    .map((file) => relative(here, file));
  expect(offenders).toEqual([]);
});

test("the worker network spec writes Agent Substrate's worker port, not our gateway port, exactly twice and no other platform name", () => {
  expect(hits(join(here, workerNetworkSpec))).toEqual(
    substrateWorkerPortNotOurGateway,
  );
});

test("the credential provider chart spec writes the provider's own port 8443, not our gateway port, exactly five times and no other platform name", () => {
  expect(hits(join(here, credentialProviderChartSpec))).toEqual(
    credentialProviderPortNotOurGateway,
  );
});

test("the names follow the overlay's platform domain and gateway port", async () => {
  const { environment } = await loadRepository("local");
  const { gateways: _declared, ...single } = environment;
  const moved = platformOf({
    ...single,
    platform: { domain: "kore.internal", organizationId: "platform" },
    gateway: { ...internalGateway(environment), port: 443 },
  });
  expect(moved).toEqual({
    domain: "kore.internal",
    registryHost: "registry.kore.internal",
    registry: "registry.kore.internal:30500",
    registryPort: 30500,
    registryName: "registry.platform.kore.internal",
    gatewayPort: 443,
    hostPort: environment.k3d?.ports[0]?.hostPort,
  });
});

test("the local overlay's own values are what the specs read", async () => {
  const { environment } = await loadRepository("local");
  const local = await localPlatform();
  expect(local.domain).toBe(environment.platform?.domain);
  expect(local.gatewayPort).toBe(internalGateway(environment).port);
  expect(local.hostPort).toBe(environment.k3d?.ports[0]?.hostPort);
});

test("the local overlay has one platform domain and no deprecated alias (ADR 0176)", async () => {
  const { environment } = await loadRepository("local");
  expect(environment.platform).toEqual({
    domain: "kore.internal",
    organizationId: "platform",
  });
});

test("the local overlay publishes no 8443 host mapping (ADR 0176)", async () => {
  const { environment } = await loadRepository("local");
  expect(
    environment.k3d?.ports.filter((port) => port.hostPort === 8443),
  ).toEqual([]);
});

test("the unit fixtures' default platform domain is the local overlay's platform.domain", async () => {
  const { environment } = await loadRepository("local");
  expect(defaultPlatformDomain).toBe(environment.platform?.domain);
});

test("a platform name is escaped to match literally inside a regular expression", () => {
  expect(new RegExp(escapeRegExp("a.b+c")).test("a.b+c")).toBe(true);
  expect(new RegExp(escapeRegExp("a.b+c")).test("aXb+c")).toBe(false);
});
