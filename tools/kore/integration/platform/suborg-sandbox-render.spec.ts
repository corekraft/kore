import assert from "node:assert/strict";
import { test } from "vitest";

import {
  composition,
  documents,
  render,
  renderStep,
  stepTemplate,
  suborgOn,
} from "./suborg-render-support.js";

const example: string[] = [
  "--set-string",
  "platformDomain=example.com",
  "--set-string",
  "platformOrganizationId=platform",
  "--set-string",
  "platformInternalDomain=internal.example.com",
];

const listenerOn: string[] = [
  ...suborgOn(false),
  ...example,
  "--set",
  "features.platform-hostname-ownership=true",
  "--set",
  "features.service-listener-sets=true",
  "--set-string",
  "internalGateway.name=kore-gateway",
  "--set-string",
  "internalGateway.namespace=kore-system",
  "--set",
  "internalGateway.port=443",
  "--set-string",
  "internalGateway.issuer=kore-local-ca",
];

const sandbox = {
  metadata: { name: "api" },
  spec: {
    tenant: "platform",
    parent: "platform",
    quota: {
      requests: { cpu: "2", memory: "4Gi" },
      pods: 10,
      storage: "20Gi",
    },
    internalZone: "api.internal.example.com",
    sandbox: true,
  },
};

function xrdSpec(rendered: string): string {
  const xrd = documents(rendered).find((document) =>
    /^ {2}name: organizations\.platform\.kore\.dev$/m.test(document),
  );
  assert.ok(xrd, "the chart renders the Organization XRD");
  return xrd;
}

function namespacesOf(rendered: string): string[] {
  return [...rendered.matchAll(/^  namespace: (\S+)$/gm)].map(
    (match) => match[1]!,
  );
}

test("with suborg-tenancy on the Organization XRD carries a sandbox boolean that defaults to false", () => {
  assert.match(
    xrdSpec(render(...suborgOn(false), ...example)),
    /^ {16}sandbox:\n {18}type: boolean\n {18}default: false$/m,
  );
});

test("with suborg-tenancy off the Organization XRD has no sandbox attribute, so the flag-off render is unchanged", () => {
  assert.doesNotMatch(xrdSpec(render(...example)), /^ {16}sandbox:$/m);
});

test("a sandbox suborg's namespace step composes only objects in the suborg's own namespace", async () => {
  const step = stepTemplate(
    composition(render(...suborgOn(false), ...example), "organization-local"),
    "compose-suborg-namespace",
  );
  const rendered = await renderStep(step, sandbox);
  assert.deepEqual(
    documents(rendered).map((document) => /^kind: (\w+)$/m.exec(document)?.[1]),
    ["Namespace", "ResourceQuota", "LimitRange"],
  );
  assert.deepEqual(
    namespacesOf(rendered),
    ["api", "api"],
    "the quota and the limits sit in the suborg's namespace and nowhere else",
  );
});

test("a sandbox suborg's Certificate is composed in its own namespace, so its teardown removes that Certificate and nothing outside the suborg", async () => {
  const step = stepTemplate(
    composition(render(...listenerOn), "organization-local"),
    "compose-suborg-listener-set",
  );
  const rendered = await renderStep(step, sandbox);
  assert.equal(
    documents(rendered).filter((document) =>
      /^kind: Certificate$/m.test(document),
    ).length,
    1,
    "exactly one Certificate renders",
  );
  assert.match(rendered, /^kind: Certificate$/m);
  assert.deepEqual(
    namespacesOf(rendered),
    ["api", "api"],
    "the ListenerSet and the Certificate both sit in the suborg's namespace",
  );
});
