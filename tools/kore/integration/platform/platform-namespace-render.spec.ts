import assert from "node:assert/strict";
import { test } from "vitest";

import { named, networkOn, render, suborgOn } from "./suborg-render-support.js";

const listenerOn: string[] = [
  ...suborgOn(true),
  "--set",
  "features.platform-hostname-ownership=true",
  "--set",
  "features.service-listener-sets=true",
  "--set-string",
  "platformOrganizationId=platform",
  "--set-string",
  "platformInternalDomain=internal.example.com",
  "--set-string",
  "internalGateway.name=kore-gateway",
  "--set-string",
  "internalGateway.namespace=kore-system",
  "--set",
  "internalGateway.port=443",
  "--set-string",
  "internalGateway.issuer=kore-local-ca",
];

const object = (rendered: string, kind: string, name: string) =>
  named(rendered, kind, name)
    ?.split("\n")
    .filter((line) => !line.startsWith("#"))
    .join("\n");

const platformNamespace = `apiVersion: v1
kind: Namespace
metadata:
  name: platform
  annotations:
    helm.sh/resource-policy: keep
  labels:
    platform.kore.dev/tenant: platform
    platform.kore.dev/organization: platform
    pod-security.kubernetes.io/enforce: restricted
    istio.io/dataplane-mode: ambient
    policy.sigstore.dev/include: "true"`;

const platformListenerSet = `apiVersion: gateway.networking.k8s.io/v1
kind: ListenerSet
metadata:
  name: internal
  namespace: platform
spec:
  parentRef:
    group: gateway.networking.k8s.io
    kind: Gateway
    name: kore-gateway
    namespace: kore-system
  listeners:
    - name: internal
      hostname: "*.platform.internal.example.com"
      port: 443
      protocol: HTTPS
      tls:
        mode: Terminate
        certificateRefs:
          - {kind: Secret, name: internal-wildcard-tls}
      allowedRoutes:
        namespaces: {from: Same}`;

const platformCertificate = `apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: internal-wildcard
  namespace: platform
spec:
  secretName: internal-wildcard-tls
  dnsNames:
    - "*.platform.internal.example.com"
  issuerRef:
    kind: ClusterIssuer
    name: kore-local-ca`;

test("a render with suborg-tenancy off has no platform namespace, listener set or certificate", () => {
  const rendered = render(
    ...listenerOn,
    "--set",
    "features.suborg-tenancy=false",
  );
  assert.equal(object(rendered, "Namespace", "platform"), undefined);
  assert.equal(object(rendered, "ListenerSet", "internal"), undefined);
  assert.equal(object(rendered, "Certificate", "internal-wildcard"), undefined);
});

test("with suborg-tenancy on the chart creates the platform namespace with its labels and the keep annotation", () => {
  assert.equal(
    object(render(...suborgOn(false)), "Namespace", "platform"),
    platformNamespace,
  );
});

test("the platform namespace carries the shared-gateway label only while platform-shared-gateway is on", () => {
  const label = 'platform.kore.dev/shared-gateway: "true"';
  assert.match(
    object(render(...suborgOn(true)), "Namespace", "platform") ?? "",
    new RegExp(`^    ${label}$`, "m"),
  );
  assert.doesNotMatch(
    object(render(...suborgOn(false)), "Namespace", "platform") ?? "",
    /shared-gateway/,
  );
});

test("with service-listener-sets off the platform has no listener set and no certificate", () => {
  const rendered = render(
    ...listenerOn,
    "--set",
    "features.service-listener-sets=false",
  );
  assert.equal(object(rendered, "ListenerSet", "internal"), undefined);
  assert.equal(object(rendered, "Certificate", "internal-wildcard"), undefined);
});

test("with platform-hostname-ownership off the platform has no listener set and no certificate", () => {
  const rendered = render(
    ...listenerOn,
    "--set",
    "features.platform-hostname-ownership=false",
  );
  assert.equal(object(rendered, "ListenerSet", "internal"), undefined);
  assert.equal(object(rendered, "Certificate", "internal-wildcard"), undefined);
});

test("with both listener flags on the platform listener set attaches to the internal Gateway on the platform wildcard", () => {
  assert.equal(
    object(render(...listenerOn), "ListenerSet", "internal"),
    platformListenerSet,
  );
});

test("with both listener flags on the platform wildcard certificate is issued by the internal Gateway's issuer", () => {
  assert.equal(
    object(render(...listenerOn), "Certificate", "internal-wildcard"),
    platformCertificate,
  );
});

test("refuses to render the platform listener set without the issuer of the internal Gateway", () => {
  assert.throws(
    () => render(...listenerOn.slice(0, -2)),
    /gateways\.internal\.issuer/,
  );
});

test("with the internal domain equal to the platform domain the chart adds no platform listener set and no certificate", () => {
  const rendered = render(
    ...listenerOn,
    "--set-string",
    "platformInternalDomain=kore.internal",
  );
  assert.match(
    object(rendered, "Namespace", "platform") ?? "",
    /^    platform\.kore\.dev\/shared-gateway: "true"$/m,
  );
  assert.equal(object(rendered, "ListenerSet", "internal"), undefined);
  assert.equal(object(rendered, "Certificate", "internal-wildcard"), undefined);
});

const platformIngressPolicy = `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: suborg-default-deny-ingress
  namespace: platform
spec:
  podSelector: {}
  policyTypes: [Ingress]
  ingress:
    - from:
        - podSelector: {}
    - from:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: kore-system
          podSelector:
            matchLabels:
              gateway.networking.k8s.io/gateway-name: kore-gateway
    - from:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: observability
    - from:
        - ipBlock:
            cidr: 169.254.7.127/32
    - from:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: kube-system
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: kore-dns
      ports:
        - port: 53
          protocol: UDP
        - port: 53
          protocol: TCP`;

const platformEgressPolicy = `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: suborg-egress
  namespace: platform
spec:
  podSelector: {}
  policyTypes: [Egress]
  egress:
    - to:
        - podSelector: {}
    - to:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: kube-system
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: kore-dns
      ports:
        - port: 53
          protocol: UDP
        - port: 53
          protocol: TCP
    - to:
        - ipBlock:
            cidr: 0.0.0.0/0
            except:
              - 10.42.0.0/16
              - 10.96.0.0/12`;

test("the platform namespace has no NetworkPolicy without both suborg-tenancy and suborg-network-policy", () => {
  assert.doesNotMatch(render(...suborgOn(false)), /^kind: NetworkPolicy$/m);
  assert.doesNotMatch(render(...networkOn), /^kind: NetworkPolicy$/m);
});

test("with both suborg flags on the platform ingress admits only its own pods, the gateway, observability, the node probe and DNS", () => {
  assert.equal(
    object(
      render(...suborgOn(false), ...networkOn),
      "NetworkPolicy",
      "suborg-default-deny-ingress",
    ),
    platformIngressPolicy,
  );
});

test("with both suborg flags on the platform egress allows everything except the pod range and the service range", () => {
  assert.equal(
    object(
      render(...suborgOn(false), ...networkOn),
      "NetworkPolicy",
      "suborg-egress",
    ),
    platformEgressPolicy,
  );
});

test("the platform ingress admits the external Gateway only while external-gateway is on", () => {
  const externalGateway = /gateway-name: kore-gateway-external$/m;
  assert.doesNotMatch(
    object(
      render(...suborgOn(false), ...networkOn),
      "NetworkPolicy",
      "suborg-default-deny-ingress",
    ) ?? "",
    externalGateway,
  );
  assert.match(
    object(
      render(
        ...suborgOn(false),
        ...networkOn,
        "--set",
        "features.external-gateway=true",
      ),
      "NetworkPolicy",
      "suborg-default-deny-ingress",
    ) ?? "",
    externalGateway,
  );
});

test("refuses to render the platform NetworkPolicies without the service CIDR", () => {
  assert.throws(
    () =>
      render(
        ...suborgOn(false),
        "--set",
        "features.suborg-network-policy=true",
      ),
    /suborgNetwork\.serviceCidr is required/,
  );
});
