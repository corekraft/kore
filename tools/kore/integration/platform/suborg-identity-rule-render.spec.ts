import assert from "node:assert/strict";
import { test } from "vitest";

import {
  composition,
  documents,
  grantPolicies,
  named,
  render,
  stepTemplate,
  suborgOn,
  networkOn,
} from "./suborg-render-support.js";

const identityRuleOn: string[] = [
  "--set",
  "features.suborg-identity-rule=true",
  "--set-string",
  "suborgNetwork.unenrolledCallers[0]=10.42.0.0/16",
  "--set-string",
  "suborgNetwork.unenrolledCallers[1]=10.44.0.0/16",
];

function principalsOf(document: string): string[] {
  return [...document.matchAll(/principals: \["([^"]+)"\]/g)].map(
    (match) => match[1]!,
  );
}

function ipBlocksOf(document: string): string[] {
  return [...document.matchAll(/ipBlocks: \["([^"]+)"\]/g)].map(
    (match) => match[1]!,
  );
}

test("with suborg-identity-rule off a service with no grants renders no grant policy", async () => {
  const rendered = await grantPolicies("leads", "api", [], networkOn);
  assert.equal(documents(rendered).length, 0);
});

test("with suborg-identity-rule on every service gets one grant AuthorizationPolicy, even with no grants", async () => {
  const rendered = await grantPolicies("leads", "api", [], identityRuleOn);
  const policies = documents(rendered).filter((document) =>
    /^kind: AuthorizationPolicy$/m.test(document),
  );
  assert.equal(policies.length, 1);
  const policy = named(rendered, "AuthorizationPolicy", "leads--grants");
  assert.ok(policy, "the grant policy keeps its name, leads--grants");
  assert.match(policy, /^  namespace: api$/m);
  assert.match(policy, /^  action: ALLOW$/m);
});

test("the identity rule selects the service's pods by its part-of label, never the whole namespace", async () => {
  const policy = named(
    await grantPolicies("leads", "api", [], identityRuleOn),
    "AuthorizationPolicy",
    "leads--grants",
  )!;
  assert.match(
    policy,
    /^spec:\n  selector:\n    matchLabels:\n      app\.kubernetes\.io\/part-of: leads$/m,
  );
  assert.doesNotMatch(policy, /selector: \{\}/);
});

test("the identity rule admits the owner's suborg, observability, the shared gateway and the recorded no-identity range, and no other caller", async () => {
  const policy = named(
    await grantPolicies("leads", "api", [], identityRuleOn),
    "AuthorizationPolicy",
    "leads--grants",
  )!;
  assert.deepEqual(principalsOf(policy), [
    "cluster.local/ns/kore-system/sa/kore-gateway",
  ]);
  assert.deepEqual(ipBlocksOf(policy), ["10.42.0.0/16", "10.44.0.0/16"]);
  assert.match(policy, /namespaces: \[api, observability\]/);
});

test("each no-identity range admits only a caller with no identity, so an enrolled caller in the range is refused", async () => {
  const policy = named(
    await grantPolicies("leads", "api", [], identityRuleOn),
    "AuthorizationPolicy",
    "leads--grants",
  )!;
  assert.match(
    policy,
    /ipBlocks: \["10\.42\.0\.0\/16"\]\n\s+notPrincipals: \["\*"\]/,
  );
  assert.match(
    policy,
    /ipBlocks: \["10\.44\.0\.0\/16"\]\n\s+notPrincipals: \["\*"\]/,
  );
});

test("a grant adds its caller beside the platform callers, and removing the grant removes it", async () => {
  const granted = named(
    await grantPolicies("leads", "api", ["ops/reports"], identityRuleOn),
    "AuthorizationPolicy",
    "leads--grants",
  )!;
  assert.deepEqual(principalsOf(granted), [
    "cluster.local/ns/kore-system/sa/kore-gateway",
    "cluster.local/ns/ops/sa/reports",
  ]);
  const removed = named(
    await grantPolicies("leads", "api", [], identityRuleOn),
    "AuthorizationPolicy",
    "leads--grants",
  )!;
  assert.doesNotMatch(removed, /ops\/sa\/reports/);
});

test("with suborg-identity-rule on and no no-identity range recorded the Service composition refuses to render, naming the flag and the field", async () => {
  await assert.rejects(
    grantPolicies(
      "leads",
      "api",
      [],
      ["--set", "features.suborg-identity-rule=true"],
    ),
    /suborg-identity-rule[\s\S]*suborgNetwork\.unenrolledCallers/,
  );
});

test("with suborg-network-policy off the identity rule composes no grant step", () => {
  const rendered = render(
    ...suborgOn(false),
    "--set",
    "features.suborg-identity-rule=true",
    "--set-string",
    "suborgNetwork.unenrolledCallers[0]=10.42.0.0/16",
  );
  assert.doesNotMatch(
    composition(rendered, "service-local"),
    /compose-grant-policies/,
  );
});

test("the grant step with the identity rule on admits each recorded no-identity range by its address", () => {
  const step = stepTemplate(
    composition(
      render(...suborgOn(false), ...networkOn, ...identityRuleOn),
      "service-local",
    ),
    "compose-grant-policies",
  );
  assert.deepEqual(ipBlocksOf(step), ["10.42.0.0/16", "10.44.0.0/16"]);
});
