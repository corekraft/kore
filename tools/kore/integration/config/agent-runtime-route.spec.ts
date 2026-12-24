import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import {
  enabledComponents,
  findRoot,
  gatewayClassName,
  loadRepository,
} from "../../src/config/index.js";
import {
  component,
  digest,
  rendered,
  withService,
  type Manifest,
} from "./agent-runtime-component-support.js";

const release = "kore-agent-runtime";
const host = "agent-runtime.platform.nonprod.corekraft.ca";
const apiPrefix = "/api/v1/agent-sandboxes";
const terminalMinutes = 75;
const tunnelIdleSeconds = 3600;
const longestPingSeconds = 30;

interface Parent {
  kind: string;
  name: string;
  namespace: string;
}

interface Route {
  parentRefs: Parent[];
  hostnames: string[];
  rules: {
    matches: { path: { type: string; value: string } }[];
    filters?: unknown[];
    timeouts: { request: string; backendRequest: string };
    backendRefs: { name: string; port: number }[];
  }[];
}

interface Listener {
  name: string;
  hostname?: string;
  tls: { certificateRefs?: { name: string }[] };
  allowedRoutes: unknown;
}

interface Certificate {
  secretName: string;
  dnsNames: string[];
  issuerRef: { kind: string; name: string };
}

async function repositoryFile(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

async function nonprod() {
  return withService(await loadRepository("nonprod"));
}

const ofKind = (manifests: Manifest[], kind: string) =>
  manifests.filter((manifest) => manifest.kind === kind);

async function routes(): Promise<Route[]> {
  const manifests = await rendered(
    await nonprod(),
    release,
    "--set-string",
    `image.digest=${digest}`,
  );
  return ofKind(manifests, "HTTPRoute").map(({ spec }) => spec as Route);
}

async function route(): Promise<Route> {
  const found = await routes();
  expect(found).toHaveLength(1);
  return found[0]!;
}

async function internalListeners(): Promise<Listener[]> {
  const manifests = await rendered(await nonprod(), "kore-platform-config");
  const gateway = ofKind(manifests, "Gateway").find(
    ({ metadata }) => metadata.name === "kore-gateway",
  );
  return (gateway!.spec as { listeners: Listener[] }).listeners;
}

const covers = (pattern: string, name: string) =>
  pattern === name ||
  (pattern.startsWith("*.") &&
    name.slice(name.indexOf(".")) === pattern.slice(1));

const minutes = (duration: string) =>
  [...duration.matchAll(/(\d+)(h|m(?!s)|s)/g)].reduce(
    (total, [, value, unit]) =>
      total + Number(value) * { h: 60, m: 1, s: 1 / 60 }[unit as "h"],
    0,
  );

test("with the flag on, nonprod routes one host name to the service, on the internal gateway only", async () => {
  const { parentRefs, hostnames, rules } = await route();

  expect(hostnames).toEqual([host]);
  expect(parentRefs).toEqual([
    { kind: "Gateway", name: "kore-gateway", namespace: "kore-system" },
  ]);
  expect(rules.flatMap((rule) => rule.backendRefs)).toEqual([
    { name: "agent-runtime", port: 8080 },
  ]);
});

test("no route of agent-runtime names the public gateway", async () => {
  const external = (await nonprod()).environment.gateways!.external!;
  const parents = (await routes()).flatMap(({ parentRefs }) => parentRefs);

  expect(parents).not.toEqual([]);
  expect(parents.map(({ name }) => name)).not.toContain(external.name);
});

test("the internal gateway admits routes from the namespace of the service", async () => {
  const repository = await nonprod();
  const listener = (await internalListeners()).find(
    ({ name }) => name === "https-platform",
  );

  expect(component(repository, release).sharedGatewayRoutes).toBe(true);
  expect(listener!.allowedRoutes).toEqual({
    namespaces: {
      from: "Selector",
      selector: {
        matchLabels: { "platform.kore.dev/shared-gateway": "true" },
      },
    },
  });
});

test("the certificate of the gateway covers the host name and comes from kore-local-ca", async () => {
  const [name] = (await route()).hostnames;
  const listeners = (await internalListeners()).filter(
    ({ hostname, tls }) =>
      tls.certificateRefs !== undefined && covers(hostname!, name!),
  );
  expect(listeners).toHaveLength(1);
  const manifests = await rendered(await nonprod(), "kore-platform-config");
  const certificate = ofKind(manifests, "Certificate")
    .map(({ spec }) => spec as Certificate)
    .find(
      ({ secretName }) =>
        secretName === listeners[0]!.tls.certificateRefs![0]!.name,
    );

  expect(certificate!.dnsNames.some((dns) => covers(dns, name!))).toBe(true);
  expect(certificate!.issuerRef).toEqual({
    kind: "ClusterIssuer",
    name: "kore-local-ca",
  });
});

test("the route opens the paths of the API and no health, metrics or management path", async () => {
  const { paths } = JSON.parse(
    await repositoryFile(
      "apps/agent-runtime/openapi/agent-runtime.openapi.json",
    ),
  ) as { paths: Record<string, unknown> };
  const matches = (await route()).rules.flatMap((rule) => rule.matches);

  expect(matches).toEqual([{ path: { type: "PathPrefix", value: apiPrefix } }]);
  expect(
    Object.keys(paths).filter(
      (path) => path !== apiPrefix && !path.startsWith(`${apiPrefix}/`),
    ),
  ).toEqual([]);
});

test("the route changes nothing in a call, so the service answers a call with no token", async () => {
  expect((await route()).rules.map((rule) => rule.filters)).toEqual([
    undefined,
  ]);
});

test("the route gives a terminal connection at least 75 minutes for the whole call", async () => {
  const limits = (await route()).rules.flatMap(({ timeouts }) => [
    minutes(timeouts.request),
    minutes(timeouts.backendRequest),
  ]);

  expect(limits).toHaveLength(2);
  expect(Math.min(...limits)).toBeGreaterThanOrEqual(terminalMinutes);
});

test("no setting of nonprod limits how long a call may be silent on the internal gateway, which Istio runs", async () => {
  const repository = await nonprod();
  const settings = [
    await repositoryFile("infra/environments/common/values/istiod.yaml"),
    await repositoryFile(
      "infra/environments/nonprod/values/mirror/istiod.yaml",
    ),
    JSON.stringify(await rendered(repository, "kore-platform-config")),
  ];

  expect(gatewayClassName(repository.environment)).toBe("istio");
  expect(settings.filter((text) => /idle/i.test(text))).toEqual([]);
});

test("the relay pings an open terminal at least each 30 seconds, so the 1 hour silence limit of the tunnel does not end it", async () => {
  const relay = await repositoryFile("apps/agent-runtime/image/relay.py");
  const seconds = Number(/^PING_SECONDS = (\d+)$/m.exec(relay)?.[1]);

  expect(seconds).toBeLessThanOrEqual(longestPingSeconds);
  expect(seconds).toBeLessThan(tunnelIdleSeconds);
  expect(relay).toContain("done.wait(PING_SECONDS)");
  expect(relay).toContain("connection.send(ws.PING)");
});

async function environments(): Promise<string[]> {
  const entries = await readdir(join(await findRoot(), "infra/environments"), {
    withFileTypes: true,
  });
  return entries
    .filter((entry) => entry.isDirectory() && entry.name !== "common")
    .map((entry) => entry.name)
    .sort();
}

test.each(await environments())(
  "the flag is off in %s, which then installs no route",
  async (environment) => {
    const repository = await loadRepository(environment);

    expect(enabledComponents(repository).map(({ name }) => name)).not.toContain(
      release,
    );
  },
);

test("the chart renders no route until kore names a shared gateway", async () => {
  const root = await findRoot();
  const { stdout } = await promisify(execFile)("helm", [
    "template",
    release,
    join(root, "apps/agent-runtime/charts/workload"),
  ]);

  expect(stdout).not.toContain("kind: HTTPRoute");
});
