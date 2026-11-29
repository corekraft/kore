import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";

import {
  composition,
  documents,
  ofKind,
  render,
  renderStep,
  root,
  stepTemplate,
  suborg,
  suborgOn,
} from "./suborg-render-support.js";

// Issue 1634 (spec #1612, ADR 0159): with suborg-tenancy, service-listener-sets and
// platform-hostname-ownership on, the Organization composition makes one ListenerSet and one
// wildcard Certificate per suborg, in the suborg's own namespace. The ListenerSet attaches to
// the internal Gateway, serves one HTTPS listener for the wildcard of the suborg's internal zone,
// and admits routes from its own namespace only. The Gateway, its namespace, its port and the
// issuer are the environment's, passed by kore. Off, the render is byte-identical to the
// suborg-tenancy golden.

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

const grantName = "crossplane-suborg-listener-sets";

/** A suborg whose internal zone is the record's default, as the XRD requires it to be. */
const api = {
  metadata: { name: "api" },
  spec: { ...suborg.spec, internalZone: "api.internal.example.com" },
};

/** The Organization composition's listener-set step, rendered for a suborg. */
async function suborgListenerSet(
  resource: Record<string, unknown> = api,
  extra: string[] = [],
): Promise<string> {
  const step = stepTemplate(
    composition(render(...listenerOn, ...extra), "organization-local"),
    "compose-suborg-listener-set",
  );
  return renderStep(step, resource);
}

/** The documents of a kind in a render, each as one string. */
function ofKindAll(rendered: string, kind: string): string[] {
  return documents(rendered).filter((document) =>
    new RegExp(`^kind: ${kind}$`, "m").test(document),
  );
}

/**
 * The one object of a kind in a render, without the comment lines Helm writes above it (its
 * `# Source:` header and the chart's own notes), so the object's own text can be compared whole.
 */
function objectOf(rendered: string, kind: string): string {
  const found = ofKind(rendered, kind);
  assert.ok(found, `a ${kind} renders`);
  return found
    .split("\n")
    .filter((line) => !line.startsWith("#"))
    .join("\n");
}

test("with service-listener-sets absent the Organization composition has no listener-set step", () => {
  assert.doesNotMatch(
    composition(render(...suborgOn(true)), "organization-local"),
    /compose-suborg-listener-set/,
  );
});

test("with service-listener-sets off the render is byte-identical to the suborg-tenancy golden, the flag adds nothing", async () => {
  const rendered = render(
    ...suborgOn(false),
    "--set",
    "features.service-listener-sets=false",
  );
  assert.equal(
    rendered,
    await readFile(
      join(
        root,
        "tools/kore/src/platform/fixtures/platform-apis.suborg-tenancy-only.yaml",
      ),
      "utf8",
    ),
  );
});

test("with the flags on the Organization composition has one listener-set step, before mark-ready", () => {
  const organization = composition(render(...listenerOn), "organization-local");
  assert.match(organization, /- step: compose-suborg-listener-set/);
  assert.ok(
    organization.indexOf("- step: compose-suborg-listener-set") <
      organization.indexOf("- step: mark-ready"),
    "the listener-set step runs before the Organization is marked ready",
  );
});

test("a suborg gets exactly one ListenerSet and one Certificate, and nothing cluster-scoped", async () => {
  const rendered = await suborgListenerSet();
  assert.equal(ofKindAll(rendered, "ListenerSet").length, 1);
  assert.equal(ofKindAll(rendered, "Certificate").length, 1);
  assert.equal(
    documents(rendered).length,
    2,
    "the step renders only the two objects, both namespaced",
  );
});

test("a suborg's ListenerSet attaches to the internal Gateway, in its own namespace", async () => {
  const listenerSet = objectOf(await suborgListenerSet(), "ListenerSet");
  assert.equal(
    listenerSet,
    `apiVersion: gateway.networking.k8s.io/v1
kind: ListenerSet
metadata:
  name: internal
  namespace: api
  annotations:
    gotemplating.fn.crossplane.io/composition-resource-name: listener-set
spec:
  parentRef:
    group: gateway.networking.k8s.io
    kind: Gateway
    name: kore-gateway
    namespace: kore-system
  listeners:
    - name: internal
      hostname: "*.api.internal.example.com"
      port: 443
      protocol: HTTPS
      tls:
        mode: Terminate
        certificateRefs:
          - {kind: Secret, name: internal-wildcard-tls}
      allowedRoutes:
        namespaces: {from: Same}`,
  );
});

test("a suborg's ListenerSet has one HTTPS wildcard listener, which admits routes from its own namespace only", async () => {
  const listenerSet = ofKind(await suborgListenerSet(), "ListenerSet")!;
  assert.equal(
    [...listenerSet.matchAll(/^    - name: /gm)].length,
    1,
    "exactly one listener",
  );
  assert.match(listenerSet, /^      protocol: HTTPS$/m);
  assert.match(listenerSet, /^        namespaces: \{from: Same\}$/m);
  assert.doesNotMatch(listenerSet, /kinds:/, "no route kind is named");
});

test("a suborg's wildcard Certificate names the wildcard of its internal zone, from the internal Gateway's issuer, into the listener's Secret", async () => {
  const certificate = objectOf(await suborgListenerSet(), "Certificate");
  assert.equal(
    certificate,
    `apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: internal-wildcard
  namespace: api
  annotations:
    gotemplating.fn.crossplane.io/composition-resource-name: certificate
spec:
  secretName: internal-wildcard-tls
  dnsNames:
    - "*.api.internal.example.com"
  issuerRef:
    kind: ClusterIssuer
    name: kore-local-ca`,
  );
});

test("the Gateway, its namespace, its port and the issuer come from the environment, not from the template", async () => {
  const rendered = await suborgListenerSet(api, [
    "--set-string",
    "internalGateway.name=other-gateway",
    "--set-string",
    "internalGateway.namespace=other-system",
    "--set",
    "internalGateway.port=9443",
    "--set-string",
    "internalGateway.issuer=other-issuer",
  ]);
  const listenerSet = ofKind(rendered, "ListenerSet")!;
  assert.match(listenerSet, /^    name: other-gateway$/m);
  assert.match(listenerSet, /^    namespace: other-system$/m);
  assert.match(listenerSet, /^      port: 9443$/m);
  const certificate = ofKind(rendered, "Certificate")!;
  assert.match(certificate, /^    name: other-issuer$/m);
});

test("the platform organization has no parent, so it composes no listener set and no certificate", async () => {
  const rendered = await suborgListenerSet({
    metadata: { name: "platform" },
    spec: { tenant: "platform", internalZone: "platform.internal.example.com" },
  });
  assert.deepEqual(
    documents(rendered),
    [],
    "no object renders for the tenant root",
  );
});

test("with platform-hostname-ownership off there is no internal zone to name, so the step renders nothing", () => {
  const rendered = render(
    ...suborgOn(true),
    "--set",
    "features.service-listener-sets=true",
  );
  assert.doesNotMatch(
    composition(rendered, "organization-local"),
    /compose-suborg-listener-set/,
  );
  assert.equal(ofKindAll(rendered, "ListenerSet").length, 0);
});

test("with suborg-tenancy off the chart renders no listener set step and no grant", () => {
  const rendered = render(
    "--set",
    "features.suborg-tenancy=false",
    "--set",
    "features.service-listener-sets=true",
    "--set",
    "features.platform-hostname-ownership=true",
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
  );
  assert.doesNotMatch(
    composition(rendered, "organization-local"),
    /compose-suborg-listener-set/,
  );
  assert.equal(grantsNamed(rendered, grantName).length, 0);
});

test("the wildcard of a suborg is the only domain the step names: the template holds no domain of its own", () => {
  const step = stepTemplate(
    composition(render(...listenerOn), "organization-local"),
    "compose-suborg-listener-set",
  );
  assert.doesNotMatch(step, /kore\.internal|example\.com|\.internal\./);
});

/** The rendered documents that carry a name, of any kind. */
function grantsNamed(rendered: string, name: string): string[] {
  return documents(rendered).filter((document) =>
    new RegExp(`^  name: ${name}$`, "m").test(document),
  );
}

test("with the flags on, a ClusterRole lets Crossplane write ListenerSets and Certificates and nothing else", () => {
  const grants = grantsNamed(render(...listenerOn), grantName);
  assert.equal(grants.length, 2, "one ClusterRole and one ClusterRoleBinding");
  const role = objectOf(grants.join("\n---\n"), "ClusterRole");
  assert.equal(
    role,
    `apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata:
  name: crossplane-suborg-listener-sets
  labels: { app.kubernetes.io/managed-by: Helm }
rules:
  - apiGroups: [gateway.networking.k8s.io]
    resources: [listenersets]
    verbs: [get, list, watch, create, update, patch, delete]
  - apiGroups: [cert-manager.io]
    resources: [certificates]
    verbs: [get, list, watch, create, update, patch, delete]`,
  );
});

test("with the flags on, a ClusterRoleBinding binds that ClusterRole to the crossplane service account", () => {
  const binding = ofKind(
    grantsNamed(render(...listenerOn), grantName).join("\n---\n"),
    "ClusterRoleBinding",
  );
  assert.ok(binding, "one ClusterRoleBinding");
  assert.match(
    binding,
    /^subjects:\n  - kind: ServiceAccount\n    name: crossplane\n    namespace: crossplane-system$/m,
  );
  assert.match(
    binding,
    /^roleRef:\n  apiGroup: rbac\.authorization\.k8s\.io\n  kind: ClusterRole\n  name: crossplane-suborg-listener-sets$/m,
  );
});
