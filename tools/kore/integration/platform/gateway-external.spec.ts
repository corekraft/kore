import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";
import {
  loadRepository,
  validateRepository,
  type Repository,
} from "../../src/config/index.js";
import { render } from "./gateway-service-support.js";

const externalFlags = [
  "platform-shared-gateway",
  "service-listener-sets",
  "external-gateway",
  "external-gateway-suborg-routes",
];

function withFeatures(
  repository: Repository,
  features: Record<string, boolean>,
): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, ...features },
    },
  };
}

function documentNamed(
  output: string,
  kind: string,
  name: string,
): string | undefined {
  return output
    .split(/^---$/m)
    .find(
      (document) =>
        new RegExp(`^kind: ${kind}$`, "m").test(document) &&
        new RegExp(`^  name: ${name}$`, "m").test(document),
    );
}

test("with external-gateway off nothing of the external Gateway renders, whatever the other flags", async () => {
  const base = await loadRepository("vps");
  const output = render(
    withFeatures(base, {
      ...Object.fromEntries(externalFlags.map((f) => [f, true])),
      "external-gateway": false,
    }),
  );
  assert.equal(
    documentNamed(output, "Gateway", "kore-gateway-external"),
    undefined,
  );
  assert.equal(
    documentNamed(output, "HTTPRoute", "kore-gateway-external-redirect"),
    undefined,
  );
  assert.doesNotMatch(output, /kore-gateway-external-service/);
});

test("with the external Gateway on and external-gateway-suborg-routes on, it has one HTTP listener on port 80 that admits only HTTPRoute, from shared-Gateway namespaces", async () => {
  const base = await loadRepository("vps");
  const output = render(
    withFeatures(base, Object.fromEntries(externalFlags.map((f) => [f, true]))),
  );
  const gateway = documentNamed(output, "Gateway", "kore-gateway-external");
  assert.ok(gateway, "the external Gateway renders");
  assert.equal(
    [...gateway.matchAll(/^    - name: /gm)].length,
    1,
    "exactly one listener",
  );
  assert.match(gateway, /^    - name: http$/m);
  assert.match(gateway, /^      port: 80$/m);
  assert.match(gateway, /^      protocol: HTTP$/m);
  assert.match(gateway, /kind: HTTPRoute/);
  assert.doesNotMatch(gateway, /kind: (TLSRoute|TCPRoute|GRPCRoute)/);
  assert.match(
    gateway,
    /namespaces: \{from: Selector, selector: \{matchLabels: \{platform\.kore\.dev\/shared-gateway: "true"\}\}\}/,
  );
});

test("the external Gateway never carries a passthrough, TCP, database or HTTPS listener, whatever other flags are on", async () => {
  const base = await loadRepository("vps");
  const output = render(
    withFeatures(base, {
      ...Object.fromEntries(externalFlags.map((f) => [f, true])),
      "database-routes": true,
      "registry-by-name": true,
      "otlp-route": true,
    }),
  );
  const gateway = documentNamed(output, "Gateway", "kore-gateway-external");
  assert.ok(gateway);
  assert.doesNotMatch(gateway, /Passthrough|protocol: (HTTPS|TLS|TCP)/);
  assert.doesNotMatch(gateway, /postgres|tls-registry|32000|5432/);
});

test("the external Gateway's redirect sends port 80 to HTTPS and is attached to its HTTP listener only", async () => {
  const base = await loadRepository("vps");
  const output = render(
    withFeatures(base, Object.fromEntries(externalFlags.map((f) => [f, true]))),
  );
  const redirect = documentNamed(
    output,
    "HTTPRoute",
    "kore-gateway-external-redirect",
  );
  assert.ok(redirect, "the redirect renders");
  assert.match(redirect, /sectionName: http/);
  assert.match(redirect, /type: RequestRedirect/);
  assert.match(redirect, /scheme: https/);
});

test.each([
  ["istio", "ConfigMap", false],
  ["agentgateway", "AgentgatewayParameters", true],
])(
  "with external-gateway on and the %s gateway class, the external Service publishes port 443 to target 443 on the HTTPS node port, beside HTTP",
  async (_gatewayClass, kind, ingressAgentgateway) => {
    const output = render(
      withFeatures(await loadRepository("vps"), {
        ...Object.fromEntries(externalFlags.map((f) => [f, true])),
        "ingress-agentgateway": ingressAgentgateway,
      }),
    );
    const service = documentNamed(
      output,
      kind,
      "kore-gateway-external-service",
    );
    assert.ok(service, "the external Service renders");
    assert.match(service, /port: 80\n\s+nodePort: 30080/);
    assert.match(
      service,
      /port: 443\n\s+targetPort: 443\n\s+name: https\n\s+protocol: TCP\n\s+nodePort: 30444/,
    );
  },
);

test("with the HTTPS node port unset the external Service publishes port 80 alone", async () => {
  const output = render(
    withFeatures(await loadRepository("vps"), {
      ...Object.fromEntries(externalFlags.map((f) => [f, true])),
      "ingress-agentgateway": false,
    }),
    ["--set", "externalGateway.service.httpsNodePort=null"],
  );
  const service = documentNamed(
    output,
    "ConfigMap",
    "kore-gateway-external-service",
  );
  assert.ok(service, "the external Service renders");
  assert.match(service, /nodePort: 30080/);
  assert.doesNotMatch(service, /port: 443/);
});

test("with the HTTP node port unset no external Service renders, so port 443 has no node port of its own", async () => {
  const output = render(
    withFeatures(await loadRepository("vps"), {
      ...Object.fromEntries(externalFlags.map((f) => [f, true])),
      "ingress-agentgateway": false,
    }),
    ["--set", "externalGateway.service.nodePort=null"],
  );
  assert.equal(
    documentNamed(output, "ConfigMap", "kore-gateway-external-service"),
    undefined,
  );
});

test("the external Gateway's Service publishes the overlay's external node port for HTTP", async () => {
  const base = await loadRepository("vps");
  const output = render(
    withFeatures(base, Object.fromEntries(externalFlags.map((f) => [f, true]))),
  );
  const service = output
    .split(/^---$/m)
    .find((d) => /kore-gateway-external-service/.test(d));
  assert.ok(service, "the external Service overlay renders");
  assert.match(service, /type: NodePort/);
  assert.match(service, /port: 80/);
  assert.match(service, /nodePort: 30080/);
});

test("the vps external node port matches the host port table for external-gateway-http", async () => {
  const base = await loadRepository("vps");
  const portTable = await readFile(
    `${base.root}/infra/hosts/vps/port-table.yaml`,
    "utf8",
  );
  const nodePort =
    /"name": "external-gateway-http"[\s\S]*?"nodePort": (\d+)/.exec(
      portTable,
    )?.[1];
  assert.equal(nodePort, "30080");
  const output = render(
    withFeatures(base, Object.fromEntries(externalFlags.map((f) => [f, true]))),
  );
  assert.match(output, new RegExp(`nodePort: ${nodePort}`));
});

test("with service-listener-sets on both Gateways admit ListenerSets only from namespaces carrying the shared-Gateway label", async () => {
  const base = await loadRepository("vps");
  const output = render(
    withFeatures(base, Object.fromEntries(externalFlags.map((f) => [f, true]))),
  );
  for (const name of ["kore-gateway", "kore-gateway-external"]) {
    const gateway = documentNamed(output, "Gateway", name);
    assert.ok(gateway, `${name} renders`);
    assert.match(
      gateway,
      /allowedListeners:\n\s+namespaces:\n\s+from: Selector\n\s+selector:\n\s+matchLabels:\n\s+platform\.kore\.dev\/shared-gateway: "true"/,
      name,
    );
  }
});

test("with service-listener-sets off neither Gateway carries an allowedListeners admission", async () => {
  const base = await loadRepository("vps");
  const output = render(
    withFeatures(base, {
      "platform-shared-gateway": true,
      "service-listener-sets": false,
      "external-gateway": false,
    }),
  );
  assert.doesNotMatch(output, /allowedListeners/);
});

test("external-gateway on with service-listener-sets off is refused, naming both flags", async () => {
  const base = await loadRepository("vps");
  await assert.rejects(
    validateRepository(
      withFeatures(base, {
        "platform-shared-gateway": true,
        "external-gateway": true,
        "service-listener-sets": false,
      }),
    ),
    /external-gateway.*service-listener-sets|service-listener-sets.*external-gateway/s,
  );
});

test("service-listener-sets on with platform-shared-gateway off is refused, naming both flags", async () => {
  const base = await loadRepository("vps");
  await assert.rejects(
    validateRepository(
      withFeatures(base, {
        "platform-shared-gateway": false,
        "service-listener-sets": true,
        "external-gateway": false,
      }),
    ),
    /service-listener-sets.*platform-shared-gateway|platform-shared-gateway.*service-listener-sets/s,
  );
});

test("the external Gateway flags, and the suborg-routes flag, are listed false in every overlay", async () => {
  for (const name of ["local", "vps", "managed-example"]) {
    const repository = await loadRepository(name);
    assert.equal(
      repository.environment.features?.["external-gateway"],
      false,
      `${name} external-gateway`,
    );
    assert.equal(
      repository.environment.features?.["service-listener-sets"],
      false,
      `${name} service-listener-sets`,
    );
    assert.equal(
      repository.environment.features?.["external-gateway-suborg-routes"],
      false,
      `${name} external-gateway-suborg-routes`,
    );
  }
});

test("with the three older flags on and external-gateway-suborg-routes off, the HTTP listener admits routes from kore-system only, as on main", async () => {
  const base = await loadRepository("vps");
  const output = render(
    withFeatures(base, {
      "platform-shared-gateway": true,
      "service-listener-sets": true,
      "external-gateway": true,
      "external-gateway-suborg-routes": false,
      "acme-dns01": true,
      "acme-issuers": true,
    }),
  );
  const gateway = documentNamed(output, "Gateway", "kore-gateway-external");
  assert.ok(gateway, "the external Gateway renders");
  const listener = gateway.slice(gateway.indexOf("- name: http"));
  assert.match(listener, /namespaces: \{from: Same\}/);
  assert.doesNotMatch(listener, /Selector/);
});

test("with external-gateway-suborg-routes on, the external Gateway's HTTP listener admits routes from shared-Gateway namespaces, so an HTTP-01 solver's route can live in its suborg namespace", async () => {
  const base = await loadRepository("vps");
  const output = render(
    withFeatures(base, {
      "platform-shared-gateway": true,
      "service-listener-sets": true,
      "external-gateway": true,
      "external-gateway-suborg-routes": true,
      "acme-dns01": true,
      "acme-issuers": true,
    }),
  );
  const gateway = documentNamed(output, "Gateway", "kore-gateway-external");
  assert.ok(gateway, "the external Gateway renders");
  assert.match(gateway, /^    - name: http$/m);
  assert.match(
    gateway,
    /namespaces: \{from: Selector, selector: \{matchLabels: \{platform\.kore\.dev\/shared-gateway: "true"\}\}\}/,
  );
});
