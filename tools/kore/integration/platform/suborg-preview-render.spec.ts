import assert from "node:assert/strict";
import { test } from "vitest";
import {
  composition,
  documents,
  mapping,
  networkOn,
  ofKind,
  render,
  renderStep,
  stepTemplate,
  suborg,
  suborgOn,
} from "./suborg-render-support.js";

const preview = {
  requests: { cpu: "1", memory: "2Gi" },
  pods: 5,
  storage: "10Gi",
};

const withPreview = { ...suborg, spec: { ...suborg.spec, preview } };

const previewStep = (rendered: string) =>
  stepTemplate(
    composition(rendered, "organization-local"),
    "compose-suborg-preview",
  );

test("with suborg-tenancy absent the Organization composition has no preview step", () => {
  assert.doesNotMatch(
    composition(render(), "organization-local"),
    /compose-suborg-preview/,
  );
});

test("with suborg-tenancy on the Organization composition has one step that composes the preview namespace", () => {
  const organization = composition(
    render(...suborgOn(false)),
    "organization-local",
  );
  assert.match(organization, /- step: compose-suborg-preview$/m);
  assert.match(organization, /- step: mark-ready/);
});

test("a suborg with a preview renders exactly its preview namespace, ResourceQuota and LimitRange", async () => {
  const rendered = await renderStep(
    previewStep(render(...suborgOn(false))),
    withPreview,
  );
  assert.deepEqual(
    documents(rendered).map((document) => /^kind: (\w+)$/m.exec(document)?.[1]),
    ["Namespace", "ResourceQuota", "LimitRange"],
  );
});

test("the preview namespace is named <suborg>--preview and carries the identity and guardrail labels of the suborg namespace", async () => {
  const rendered = await renderStep(
    previewStep(render(...suborgOn(false))),
    withPreview,
  );
  const namespace = ofKind(rendered, "Namespace")!;
  assert.match(namespace, /^metadata:\n  name: api--preview$/m);
  assert.deepEqual(mapping(namespace, "labels"), {
    "platform.kore.dev/tenant": "platform",
    "platform.kore.dev/organization": "api",
    "pod-security.kubernetes.io/enforce": "restricted",
    "istio.io/dataplane-mode": "ambient",
    "policy.sigstore.dev/include": "true",
  });
});

test("the preview namespace carries no shared-gateway label, even while platform-shared-gateway is on, so no route of it is admitted (its follow-up adds the label)", async () => {
  const on = await renderStep(
    previewStep(render(...suborgOn(true))),
    withPreview,
  );
  assert.doesNotMatch(on, /platform\.kore\.dev\/shared-gateway/);
  assert.deepEqual(mapping(ofKind(on, "Namespace")!, "labels"), {
    "platform.kore.dev/tenant": "platform",
    "platform.kore.dev/organization": "api",
    "pod-security.kubernetes.io/enforce": "restricted",
    "istio.io/dataplane-mode": "ambient",
    "policy.sigstore.dev/include": "true",
  });
});

test("the preview's ResourceQuota and LimitRange take the preview's requests, in the preview namespace", async () => {
  const rendered = await renderStep(
    previewStep(render(...suborgOn(false))),
    withPreview,
  );
  const quota = ofKind(rendered, "ResourceQuota")!;
  assert.match(quota, /^  namespace: api--preview$/m);
  assert.deepEqual(mapping(quota, "hard"), {
    "requests.cpu": "1",
    "requests.memory": "2Gi",
    pods: "5",
    "requests.storage": "10Gi",
  });
  const limits = ofKind(rendered, "LimitRange")!;
  assert.match(limits, /^  namespace: api--preview$/m);
  assert.match(limits, /^\s+cpu: "1"$/m);
  assert.match(limits, /^\s+memory: "2Gi"$/m);
  assert.match(limits, /^\s+storage: "10Gi"$/m);
});

test("a suborg with no preview renders no preview object", async () => {
  const rendered = await renderStep(
    previewStep(render(...suborgOn(false))),
    suborg,
  );
  assert.deepEqual(documents(rendered), []);
});

test("a preview leaves the suborg's own namespace, quota and limits exactly as they are", async () => {
  const namespaceStep = stepTemplate(
    composition(render(...suborgOn(false)), "organization-local"),
    "compose-suborg-namespace",
  );
  assert.equal(
    await renderStep(namespaceStep, withPreview),
    await renderStep(namespaceStep, suborg),
  );
});

test("with suborg-network-policy on, the preview namespace gets the same default-deny and egress policies as its suborg", async () => {
  const network = stepTemplate(
    composition(render(...suborgOn(false), ...networkOn), "organization-local"),
    "compose-suborg-network-policies",
  );
  const rendered = await renderStep(network, withPreview);
  const policies = documents(rendered).filter((document) =>
    /^kind: NetworkPolicy$/m.test(document),
  );
  assert.equal(policies.length, 4);
  assert.equal(
    policies.filter((document) => /^  namespace: api--preview$/m.test(document))
      .length,
    2,
  );
  assert.equal(
    policies.filter((document) => /^  namespace: api$/m.test(document)).length,
    2,
  );
});

test("with suborg-network-policy on and no preview, the suborg alone gets its policies", async () => {
  const network = stepTemplate(
    composition(render(...suborgOn(false), ...networkOn), "organization-local"),
    "compose-suborg-network-policies",
  );
  const rendered = await renderStep(network, suborg);
  assert.equal(
    documents(rendered).filter((document) =>
      /^kind: NetworkPolicy$/m.test(document),
    ).length,
    2,
  );
  assert.doesNotMatch(rendered, /--preview/);
});
