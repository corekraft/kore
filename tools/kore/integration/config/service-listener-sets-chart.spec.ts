import assert from "node:assert/strict";
import { expect, test } from "vitest";
import {
  images,
  goldenIngress,
  ownGateway,
  sharedGateway,
  workload,
  flagOn,
  flagOff,
  gateways,
  internalRecord,
  externalDefault,
  externalList,
  namesArgs,
  render,
  golden,
  withoutSourceHeaders,
  ofKind,
  type Fixture,
} from "./service-listener-sets-support.js";

test("with the flag off the default render is byte-identical to main's golden", async () => {
  const rendered = await render(...images, ...flagOff);
  assert.equal(
    withoutSourceHeaders(rendered),
    withoutSourceHeaders(
      await golden("golden-path-workload-default.golden.yaml"),
    ),
  );
});

test("with the flag off the own-gateway render is byte-identical to main's golden", async () => {
  const rendered = await render(
    ...images,
    ...goldenIngress,
    ...ownGateway,
    ...flagOff,
  );
  assert.equal(
    withoutSourceHeaders(rendered),
    withoutSourceHeaders(
      await golden("golden-path-workload-ingress.golden.yaml"),
    ),
  );
});

test("with the flag off the shared-gateway render is byte-identical to main's golden", async () => {
  const rendered = await render(
    ...images,
    ...goldenIngress,
    ...sharedGateway,
    ...flagOff,
  );
  assert.equal(
    withoutSourceHeaders(rendered),
    withoutSourceHeaders(
      await golden("golden-path-workload-shared-gateway.golden.yaml"),
    ),
  );
});

test("with the flag on an internal service renders one route on its internal name, and no Gateway, Certificate or ListenerSet", async () => {
  const rendered = await render(
    ...workload,
    ...gateways,
    ...namesArgs(internalRecord),
    ...flagOn,
  );
  const routes = ofKind(rendered, "HTTPRoute");
  expect(routes).toHaveLength(1);
  expect(routes[0]).toContain(`    - "auth.acme.example.com"\n`);
  expect(ofKind(rendered, "Gateway")).toHaveLength(0);
  expect(ofKind(rendered, "Certificate")).toHaveLength(0);
  expect(ofKind(rendered, "ListenerSet")).toHaveLength(0);
});

test("with the flag on an external service with no list renders its default public name beside its internal name, with one ListenerSet for that public name", async () => {
  const rendered = await render(
    ...workload,
    ...gateways,
    ...namesArgs(externalDefault),
    ...flagOn,
  );
  const [route] = ofKind(rendered, "HTTPRoute");
  expect(route).toContain(`    - "auth.acme.internal.example.com"\n`);
  expect(route).toContain(`    - "auth.acme.example.com"\n`);
  const listenerSets = ofKind(rendered, "ListenerSet");
  expect(listenerSets).toHaveLength(1);
  expect(listenerSets[0]).toContain(`hostname: "auth.acme.example.com"`);
});

test("with the flag on an external service with a list renders exactly the listed names beside its internal name, and one ListenerSet per listed public name", async () => {
  const rendered = await render(
    ...workload,
    ...gateways,
    ...namesArgs(externalList),
    ...flagOn,
  );
  const [route] = ofKind(rendered, "HTTPRoute");
  expect(route).toContain(`    - "auth.acme.internal.example.com"\n`);
  expect(route).toContain(`    - "login.example.com"\n`);
  expect(route).toContain(`    - "shop.example.com"\n`);
  expect(route).not.toContain("auth.acme.example.com");
  const listenerSets = ofKind(rendered, "ListenerSet");
  expect(listenerSets).toHaveLength(2);
  const claimed = listenerSets.join("\n");
  expect(claimed).toContain(`hostname: "login.example.com"`);
  expect(claimed).toContain(`hostname: "shop.example.com"`);
  expect(claimed).toContain("name: kore-gateway-external\n");
});

test("with the flag on an internal service with a listed public name renders no public name and no ListenerSet, since only an external service is exposed", async () => {
  const rendered = await render(
    ...workload,
    ...gateways,
    ...namesArgs({ ...internalRecord, public: ["login.example.com"] }),
    ...flagOn,
  );
  const [route] = ofKind(rendered, "HTTPRoute");
  expect(route).not.toContain("login.example.com");
  expect(ofKind(rendered, "ListenerSet")).toHaveLength(0);
});

test("with the flag on each external route's parents include the ListenerSet of each public name, on its https listener, beside the Gateways", async () => {
  const rendered = await render(
    ...workload,
    ...gateways,
    ...namesArgs(externalList),
    ...flagOn,
  );
  const [route] = ofKind(rendered, "HTTPRoute");
  const parents = route!.slice(0, route!.indexOf("  hostnames:"));
  expect(parents).toContain("kind: ListenerSet\n");
  expect(parents).toContain("name: auth-external-0c6ca083\n");
  expect(parents).toContain("name: auth-external-951623a2\n");
  expect(parents).toContain("kind: ListenerSet\n");
  expect(parents).toContain("name: internal\n");
  expect(parents.match(/sectionName: https\n/g)).toHaveLength(3);
  expect(parents).not.toContain("sectionName: http\n");
});

test("with the flag on an external route's ListenerSet parent names the secret the external certificate issues", async () => {
  const rendered = await render(
    ...workload,
    ...gateways,
    ...namesArgs(externalDefault),
    "--set-json",
    'externalCertificates={"issuer":"kore-local-ca","names":["auth.acme.example.com"],"http01":{"labelKey":"acme.kore.dev/http01","labelValue":"true"}}',
    ...flagOn,
  );
  const [certificate] = ofKind(rendered, "Certificate");
  const [listenerSet] = ofKind(rendered, "ListenerSet");
  const secret = /secretName: (\S+)/.exec(certificate!)![1];
  expect(listenerSet).toContain(`name: ${secret}}`);
});

test("with the flag on every route names its HTTPS listener as its section and attaches to no port 80 listener", async () => {
  for (const input of [internalRecord, externalDefault, externalList]) {
    const rendered = await render(
      ...workload,
      ...gateways,
      ...namesArgs(input),
      ...flagOn,
    );
    const [route] = ofKind(rendered, "HTTPRoute");
    expect(route).toContain("sectionName: https\n");
    expect(route).not.toContain("sectionName: http\n");
  }
});

test("with the flag on a route parents on the internal Gateway and never directly on the external Gateway, even for an external service", async () => {
  const internal = await render(
    ...workload,
    ...gateways,
    ...namesArgs(internalRecord),
    ...flagOn,
  );
  const external = await render(
    ...workload,
    ...gateways,
    ...namesArgs(externalDefault),
    ...flagOn,
  );
  const [internalRoute] = ofKind(internal, "HTTPRoute");
  const [externalRoute] = ofKind(external, "HTTPRoute");
  expect(internalRoute).toContain("name: kore-gateway\n");
  expect(internalRoute).not.toContain("name: kore-gateway-external\n");
  expect(externalRoute).toContain("name: kore-gateway\n");
  expect(externalRoute).not.toContain("name: kore-gateway-external\n");
});

test("with the flag on a ListenerSet and its route's ListenerSet parent name the suborg namespace, the release namespace being the same", async () => {
  const rendered = await render(
    ...workload,
    ...gateways,
    ...namesArgs(externalDefault),
    ...flagOn,
  );
  const [listenerSet] = ofKind(rendered, "ListenerSet");
  const [route] = ofKind(rendered, "HTTPRoute");
  expect(listenerSet).toContain(
    "metadata:\n  name: auth-external-8468656c\n  namespace: acme\n",
  );
  expect(route).toContain(
    "      name: auth-external-8468656c\n      namespace: acme\n",
  );
});

const withoutSetting = (args: string[], prefix: string): string[] => {
  const kept: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (
      (args[i] === "--set" || args[i] === "--set-json") &&
      args[i + 1]?.startsWith(prefix)
    ) {
      i++;
      continue;
    }
    kept.push(args[i]!);
  }
  return kept;
};

test.each([
  [
    "ingress.names",
    "ingress.names=",
    "ingress.names is required while service-listener-sets is on: set it to the service's internal and public names, or turn service-listener-sets off; no kore delivery passes it yet",
  ],
  [
    "ingress.internalGateway",
    "ingress.internalGateway.",
    "ingress.internalGateway is required while service-listener-sets is on: set its name and namespace to the internal platform Gateway, or turn service-listener-sets off; no kore delivery passes it yet",
  ],
  [
    "ingress.internalListenerSet",
    "ingress.internalListenerSet.",
    "ingress.internalListenerSet is required while service-listener-sets is on: the namespace of the suborg's internal ListenerSet; set that namespace, or turn service-listener-sets off; no kore delivery passes it yet",
  ],
  [
    "ingress.externalGateway",
    "ingress.externalGateway.",
    "ingress.externalGateway is required for an external service while service-listener-sets is on: set its name and namespace to the external platform Gateway, or turn service-listener-sets off; no kore delivery passes it yet",
  ],
])(
  "with the flag on a missing %s is refused with a message that names the remedy and the flag to turn off",
  async (_value, prefix, message) => {
    await expect(
      render(
        ...withoutSetting(
          [...workload, ...gateways, ...namesArgs(externalDefault), ...flagOn],
          prefix,
        ),
      ),
    ).rejects.toThrow(message);
  },
);

const platformRecord: Fixture = {
  gateway: "internal",
  internal: "auth.platform.kore.internal",
  public: [],
};

test("with the internal and platform domains equal a platform service's route parents on the https-platform listener of the internal Gateway, and on no internal ListenerSet", async () => {
  const rendered = await render(
    ...workload,
    ...gateways,
    ...namesArgs(platformRecord),
    "--set",
    "ingress.internalListenerSet.namespace=platform",
    "--set",
    "ingress.internalGateway.sectionName=https-platform",
    ...flagOn,
    "--namespace",
    "platform",
  );
  const [route] = ofKind(rendered, "HTTPRoute");
  const parents = route!.slice(0, route!.indexOf("  hostnames:"));
  expect(parents).toContain("name: kore-gateway\n");
  expect(parents).toContain("sectionName: https-platform\n");
  expect(parents).not.toContain("sectionName: https\n");
  expect(parents).not.toContain("kind: ListenerSet\n");
  expect(route).toContain(`    - "auth.platform.kore.internal"\n`);
});

test("with the internal and platform domains unequal a platform service's route keeps its https parent and its internal ListenerSet parent", async () => {
  const rendered = await render(
    ...workload,
    ...gateways,
    ...namesArgs(platformRecord),
    "--set",
    "ingress.internalListenerSet.namespace=platform",
    ...flagOn,
    "--namespace",
    "platform",
  );
  const [route] = ofKind(rendered, "HTTPRoute");
  const parents = route!.slice(0, route!.indexOf("  hostnames:"));
  expect(parents).toContain("sectionName: https\n");
  expect(parents).not.toContain("sectionName: https-platform\n");
  expect(parents).toContain("kind: ListenerSet\n");
  expect(parents).toContain("name: internal\n");
});

test("with the flag on a service whose release namespace is not its suborg namespace is refused, naming both", async () => {
  await expect(
    render(
      ...workload,
      ...gateways,
      ...namesArgs(externalDefault),
      ...flagOn,
      "--namespace",
      "auth--prod",
    ),
  ).rejects.toThrow(
    /release namespace auth--prod is not its suborg namespace acme/,
  );
});
