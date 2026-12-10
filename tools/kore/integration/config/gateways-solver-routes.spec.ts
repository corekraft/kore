import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const chart = "infra/charts/platform-config";
const sharedGatewayLabel = "platform.kore.dev/shared-gateway";
const gatewayNamespace = "kore-system";

interface Flags {
  sharedGateway: boolean;
  serviceListenerSets: boolean;
  suborgRoutes: boolean;
}

interface Namespace {
  name: string;
  labels: Record<string, string>;
}

const suborgNamespace: Namespace = {
  name: "acme",
  labels: { [sharedGatewayLabel]: "true" },
};
const unlabelledNamespace: Namespace = { name: "stranger", labels: {} };

const externalGatewayOnMain = `apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: kore-gateway-external
  namespace: kore-system
  labels:
    {app.kubernetes.io/managed-by: Helm, platform.kore.dev/gateway: external}
spec:
  gatewayClassName: agentgateway
  listeners:
    - name: http
      port: 80
      protocol: HTTP
      allowedRoutes:
        kinds: [{kind: HTTPRoute}]
        namespaces: {from: Same}`;

async function render({
  sharedGateway,
  serviceListenerSets,
  suborgRoutes,
}: Flags): Promise<string> {
  const features = {
    "platform-shared-gateway": sharedGateway,
    "service-listener-sets": serviceListenerSets,
    "external-gateway": true,
    "external-gateway-suborg-routes": suborgRoutes,
  };
  const { stdout } = await run("helm", [
    "template",
    "kore-platform-config",
    join(await findRoot(), chart),
    "--namespace",
    gatewayNamespace,
    "--set",
    "gateway.className=agentgateway",
    "--set",
    "gateway.hostname=kore.example.com",
    "--set",
    "gateway.platformHostname=platform.example.com",
    "--set-json",
    `features=${JSON.stringify(features)}`,
  ]);
  return stdout;
}

const documents = (rendered: string): string[] => rendered.split(/^---$/m);

function documentOf(rendered: string, kind: string, name: string): string {
  const found = documents(rendered).find(
    (doc) =>
      new RegExp(`^kind: ${kind}$`, "m").test(doc) &&
      new RegExp(`^  name: ${name}$`, "m").test(doc),
  );
  assert.ok(found, `the chart renders a ${kind} named ${name}`);
  return found;
}

function flowMap(text: string): Record<string, string> {
  return Object.fromEntries(
    text
      .split(", ")
      .filter((pair) => pair !== "")
      .map((pair) => {
        const colon = pair.indexOf(":");
        return [
          pair.slice(0, colon),
          pair
            .slice(colon + 1)
            .trim()
            .replace(/^"(.*)"$/, "$1"),
        ];
      }),
  );
}

function labelsOf(rendered: string, name: string): Record<string, string> {
  const namespace = documentOf(rendered, "Namespace", name);
  const labels = /labels: \{([^}]*)\}/.exec(namespace)?.[1];
  assert.ok(labels, `the namespace ${name} carries labels`);
  return flowMap(labels);
}

function httpListener(gateway: string): string {
  const listener = gateway
    .split(/^    - name: /m)
    .find((part) => part.startsWith("http\n"));
  assert.ok(listener, "the external Gateway has an http listener");
  return listener;
}

function admits(listener: string, namespace: Namespace): boolean {
  const allowed = /namespaces: (\{.*\})/.exec(listener)?.[1];
  assert.ok(allowed, "the http listener names the namespaces it admits");
  if (allowed.includes("from: Same")) {
    return namespace.name === gatewayNamespace;
  }
  const matchLabels = /matchLabels: \{([^}]*)\}/.exec(allowed)?.[1];
  assert.ok(matchLabels, "the http listener selects namespaces by label");
  return Object.entries(flowMap(matchLabels)).every(
    ([key, value]) => namespace.labels[key] === value,
  );
}

test("with external-gateway-suborg-routes, service-listener-sets and platform-shared-gateway on, the port 80 listener admits a solver route from a labelled suborg namespace", async () => {
  const rendered = await render({
    sharedGateway: true,
    serviceListenerSets: true,
    suborgRoutes: true,
  });
  const listener = httpListener(
    documentOf(rendered, "Gateway", "kore-gateway-external"),
  );
  assert.match(listener, /^      port: 80$/m);
  assert.equal(admits(listener, suborgNamespace), true);
});

test("the redirect route stays attached to the port 80 listener, and kore-system is admitted, with platform-shared-gateway on and off", async () => {
  for (const sharedGateway of [true, false]) {
    const rendered = await render({
      sharedGateway,
      serviceListenerSets: true,
      suborgRoutes: true,
    });
    const redirect = documentOf(
      rendered,
      "HTTPRoute",
      "kore-gateway-external-redirect",
    );
    assert.match(
      redirect,
      /name: kore-gateway-external\n\s+namespace: kore-system\n\s+sectionName: http$/m,
    );
    const listener = httpListener(
      documentOf(rendered, "Gateway", "kore-gateway-external"),
    );
    const kubeSystem: Namespace = {
      name: gatewayNamespace,
      labels: labelsOf(rendered, gatewayNamespace),
    };
    assert.equal(
      admits(listener, kubeSystem),
      true,
      `kore-system is admitted with platform-shared-gateway ${sharedGateway ? "on" : "off"}`,
    );
  }
});

test("a namespace without the shared-gateway label cannot attach a route to the port 80 listener, with platform-shared-gateway on or off", async () => {
  for (const sharedGateway of [true, false]) {
    const rendered = await render({
      sharedGateway,
      serviceListenerSets: true,
      suborgRoutes: true,
    });
    const listener = httpListener(
      documentOf(rendered, "Gateway", "kore-gateway-external"),
    );
    assert.equal(
      admits(listener, unlabelledNamespace),
      false,
      `a namespace without the label is refused with platform-shared-gateway ${sharedGateway ? "on" : "off"}`,
    );
  }
});

test("with the three older flags on and external-gateway-suborg-routes off, the port 80 listener admits kore-system only, as on main", async () => {
  const rendered = await render({
    sharedGateway: true,
    serviceListenerSets: true,
    suborgRoutes: false,
  });
  const listener = httpListener(
    documentOf(rendered, "Gateway", "kore-gateway-external"),
  );
  assert.equal(admits(listener, suborgNamespace), false);
  assert.equal(
    admits(listener, {
      name: gatewayNamespace,
      labels: labelsOf(rendered, gatewayNamespace),
    }),
    true,
  );
});

test("with service-listener-sets off the external Gateway admits routes from kore-system only, and its port 80 listener is unchanged", async () => {
  const rendered = await render({
    sharedGateway: true,
    serviceListenerSets: false,
    suborgRoutes: false,
  });
  assert.equal(
    documentOf(rendered, "Gateway", "kore-gateway-external")
      .replace(/^# Source: .*\n/m, "")
      .trim(),
    externalGatewayOnMain,
  );
});
