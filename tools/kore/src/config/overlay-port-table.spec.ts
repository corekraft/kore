import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment, fakeRepository } from "./config-support.js";
import { exists } from "./files.js";
import { loadJSON } from "./overlay-files.js";
import { hostPortTableErrors } from "./overlay-port-table.js";
import type { Repository } from "./types.js";

vi.mock("node:path");
vi.mock("./files.js", () => ({ exists: vi.fn() }));
vi.mock("./overlay-files.js", () => ({ loadJSON: vi.fn() }));

const tablePath = "/repo/infra/hosts/vps/port-table.yaml";
const gatewayValues =
  "/repo/infra/environments/vps/values/platform-config.yaml";
const dnsValues =
  "/repo/infra/environments/vps/values/mirror/platform-dns.yaml";

const publish = [
  { service: "kore-gateway-external", nodePort: 30080 },
  { service: "kore-gateway-external", nodePort: 30444 },
  { service: "kore-gateway", nodePort: 30443 },
  { service: "platform-dns", nodePort: 31053 },
];

const dnsGateOn = {
  "host-published-ports": true,
  "platform-dns-host-address": true,
};

let files: Record<string, unknown> = {};

beforeEach(() => {
  vi.clearAllMocks();
  files = { [tablePath]: { publish } };
  vi.mocked(join).mockImplementation((...parts: string[]) => parts.join("/"));
  vi.mocked(exists).mockImplementation(async (path) => path in files);
  vi.mocked(loadJSON).mockImplementation(async (path) => files[path]);
});

const vpsRepository = (
  features: Record<string, boolean> = { "host-published-ports": true },
): Repository =>
  fakeRepository({
    root: "/repo",
    environment: fakeEnvironment({
      name: "vps",
      features,
      componentValues: {
        "kore-platform-config": [
          "infra/environments/vps/values/platform-config.yaml",
        ],
        "kore-platform-dns": [
          "infra/environments/vps/values/mirror/platform-dns.yaml",
        ],
      },
    }),
  });

test("with host-published-ports off, the port table is not read and an unlisted node port is not refused", async () => {
  files[gatewayValues] = { externalGateway: { service: { nodePort: 30099 } } };
  expect(
    await hostPortTableErrors(vpsRepository({ "host-published-ports": false })),
  ).toEqual([]);
  expect(loadJSON).not.toHaveBeenCalled();
});

test("with host-published-ports not declared in the environment, the port table is not read", async () => {
  files[gatewayValues] = { externalGateway: { service: { nodePort: 30099 } } };
  expect(await hostPortTableErrors(vpsRepository({}))).toEqual([]);
  expect(loadJSON).not.toHaveBeenCalled();
});

test("a vps overlay whose Gateway node ports the table publishes is accepted", async () => {
  files[gatewayValues] = {
    externalGateway: { service: { nodePort: 30080 } },
    gateway: { service: { type: "NodePort", nodePort: 30443 } },
  };
  expect(await hostPortTableErrors(vpsRepository())).toEqual([]);
});

test("a vps overlay whose external Gateway HTTPS node port the table publishes is accepted", async () => {
  files[gatewayValues] = {
    externalGateway: { service: { nodePort: 30080, httpsNodePort: 30444 } },
    gateway: { service: { type: "NodePort", nodePort: 30443 } },
  };
  expect(await hostPortTableErrors(vpsRepository())).toEqual([]);
});

test("an external Gateway HTTPS node port the table does not publish is refused by name, with its key, values file, service and the table", async () => {
  files[gatewayValues] = {
    externalGateway: { service: { nodePort: 30080, httpsNodePort: 30099 } },
    gateway: { service: { type: "NodePort", nodePort: 30443 } },
  };
  expect(await hostPortTableErrors(vpsRepository())).toEqual([
    "kore-platform-config: externalGateway.service.httpsNodePort 30099 in infra/environments/vps/values/platform-config.yaml is not published for kore-gateway-external in infra/hosts/vps/port-table.yaml; publish it in the table, then rerun the check; no host run publishes the table now, because kore-vps expired",
  ]);
});

test("an external Gateway node port the table does not publish is refused by name, with its key, values file, service and the table", async () => {
  files[gatewayValues] = {
    externalGateway: { service: { nodePort: 30099 } },
    gateway: { service: { type: "NodePort", nodePort: 30443 } },
  };
  expect(await hostPortTableErrors(vpsRepository())).toEqual([
    "kore-platform-config: externalGateway.service.nodePort 30099 in infra/environments/vps/values/platform-config.yaml is not published for kore-gateway-external in infra/hosts/vps/port-table.yaml; publish it in the table, then rerun the check; no host run publishes the table now, because kore-vps expired",
  ]);
});

test("a node port published for another Gateway's service is refused, since a port matches its own service", async () => {
  files[gatewayValues] = {
    gateway: { service: { type: "NodePort", nodePort: 30080 } },
  };
  expect(await hostPortTableErrors(vpsRepository())).toEqual([
    "kore-platform-config: gateway.service.nodePort 30080 in infra/environments/vps/values/platform-config.yaml is not published for kore-gateway in infra/hosts/vps/port-table.yaml; publish it in the table, then rerun the check; no host run publishes the table now, because kore-vps expired",
  ]);
});

test("a node port written as text is compared as its number, so an unlisted text port is refused and a listed one accepted", async () => {
  files[gatewayValues] = {
    externalGateway: { service: { nodePort: "30099" } },
    gateway: { service: { type: "NodePort", nodePort: 30443 } },
  };
  expect(await hostPortTableErrors(vpsRepository())).toHaveLength(1);
  files[gatewayValues] = {
    externalGateway: { service: { nodePort: "30080" } },
    gateway: { service: { type: "NodePort", nodePort: 30443 } },
  };
  expect(await hostPortTableErrors(vpsRepository())).toEqual([]);
});

test("an unset node port declares nothing to check", async () => {
  files[gatewayValues] = {
    externalGateway: { service: { nodePort: null } },
    gateway: { service: { type: "NodePort", nodePort: null } },
  };
  expect(await hostPortTableErrors(vpsRepository())).toEqual([]);
});

test("with host-published-ports on, a Gateway Service type other than NodePort is refused, naming the key, the values file and the port table", async () => {
  files[gatewayValues] = { gateway: { service: { type: "ClusterIP" } } };
  expect(await hostPortTableErrors(vpsRepository())).toEqual([
    "kore-platform-config: gateway.service.type is ClusterIP in infra/environments/vps/values/platform-config.yaml, but host-published-ports needs NodePort for kore-gateway, whose node ports infra/hosts/vps/port-table.yaml publishes; set gateway.service.type to NodePort",
  ]);
});

test("with host-published-ports on, an unset Gateway Service type passes, since the chart derives NodePort from the published node port", async () => {
  files[gatewayValues] = { externalGateway: { service: { nodePort: 30080 } } };
  expect(await hostPortTableErrors(vpsRepository())).toEqual([]);
});

test("a values file the overlay names but that does not exist is skipped, since the overlay's own check names it", async () => {
  expect(await hostPortTableErrors(vpsRepository())).toEqual([]);
});

test("a port table that does not exist is refused by name, since the flag needs the host's facts", async () => {
  delete files[tablePath];
  files[gatewayValues] = { externalGateway: { service: { nodePort: 30080 } } };
  expect(await hostPortTableErrors(vpsRepository())).toEqual([
    "infra/hosts/vps/port-table.yaml does not exist; host-published-ports needs the host's port table. Restore infra/hosts/vps/port-table.yaml, or set host-published-ports to false in the vps overlay",
  ]);
});

test("with platform-dns-host-address on, a platform DNS node port the table does not publish is refused by name, with its key, values file, service and the table", async () => {
  files[dnsValues] = { service: { nodePort: 31099 } };
  expect(await hostPortTableErrors(vpsRepository(dnsGateOn))).toEqual([
    "kore-platform-dns: service.nodePort 31099 in infra/environments/vps/values/mirror/platform-dns.yaml is not published for platform-dns in infra/hosts/vps/port-table.yaml; publish it in the table, then rerun the check; no host run publishes the table now, because kore-vps expired",
  ]);
});

test("with platform-dns-host-address on, the platform DNS node port the table publishes for platform-dns is accepted", async () => {
  files[dnsValues] = { service: { nodePort: 31053 } };
  expect(await hostPortTableErrors(vpsRepository(dnsGateOn))).toEqual([]);
});

test("with platform-dns-host-address on, a node port the table publishes only for a Gateway Service is refused for platform-dns", async () => {
  files[dnsValues] = { service: { nodePort: 30080 } };
  expect(await hostPortTableErrors(vpsRepository(dnsGateOn))).toHaveLength(1);
});

test("with platform-dns-host-address on, a platform DNS overlay with no service node port declares nothing to check", async () => {
  files[dnsValues] = { service: { type: "ClusterIP" } };
  expect(await hostPortTableErrors(vpsRepository(dnsGateOn))).toEqual([]);
});

test("with platform-dns-host-address off, an unlisted platform DNS node port is not refused, and an unlisted Gateway node port still is", async () => {
  files[dnsValues] = { service: { nodePort: 31099 } };
  files[gatewayValues] = { externalGateway: { service: { nodePort: 30099 } } };
  expect(
    await hostPortTableErrors(
      vpsRepository({
        "host-published-ports": true,
        "platform-dns-host-address": false,
      }),
    ),
  ).toEqual([
    "kore-platform-config: externalGateway.service.nodePort 30099 in infra/environments/vps/values/platform-config.yaml is not published for kore-gateway-external in infra/hosts/vps/port-table.yaml; publish it in the table, then rerun the check; no host run publishes the table now, because kore-vps expired",
  ]);
});

test("with host-published-ports off, the platform DNS check does not read the port table even when platform-dns-host-address is on", async () => {
  files[dnsValues] = { service: { nodePort: 31099 } };
  expect(
    await hostPortTableErrors(
      vpsRepository({
        "host-published-ports": false,
        "platform-dns-host-address": true,
      }),
    ),
  ).toEqual([]);
  expect(loadJSON).not.toHaveBeenCalled();
});
