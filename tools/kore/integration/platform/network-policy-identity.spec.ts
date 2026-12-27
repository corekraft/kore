import assert from "node:assert/strict";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";
import { renderIdentityRule } from "../../src/testing/network-policy-identity.js";
import { throwawayNames } from "../../src/testing/network-policy-proof.js";

interface Source {
  principals?: string[];
  namespaces?: string[];
  ipBlocks?: string[];
  notPrincipals?: string[];
}

interface Rule {
  metadata: { name: string; namespace: string };
  spec: {
    action: string;
    selector: { matchLabels?: Record<string, string> };
    rules: { from: { source: Source }[] }[];
  };
}

const names = throwawayNames("a1b2c3", "enrolled");
const GATEWAY = "cluster.local/ns/kore-system/sa/kore-gateway";
const ALLOWED = `cluster.local/ns/${names.source}/sa/netpol-allowed`;
const STRANGER = `cluster.local/ns/${names.source}/sa/netpol-stranger`;

const rule = (await renderIdentityRule(
  new ProcessRunner(),
  await findRoot(),
  names,
)) as unknown as Rule;

const sources = (): Source[] =>
  rule.spec.rules.flatMap((entry) => entry.from.map((from) => from.source));

const principals = (): string[] =>
  sources().flatMap((source) => source.principals ?? []);

const namespaces = (): string[] =>
  sources().flatMap((source) => source.namespaces ?? []);

test("the identity rule admits the allowed client's account and the gateway, and no other account", () => {
  assert.deepEqual(principals(), [GATEWAY, ALLOWED]);
  assert.ok(!principals().includes(STRANGER));
});

test("the source namespace is not admitted as a whole, only the target namespace and observability are", () => {
  assert.deepEqual(namespaces(), [names.target, "observability"]);
  assert.ok(!namespaces().includes(names.source));
});

test("each source with an address range admits only a caller with no identity, and at least one range is rendered", () => {
  const ranged = sources().filter((source) => source.ipBlocks !== undefined);
  assert.ok(ranged.length > 0, "the rule renders an address range");
  for (const source of ranged) {
    assert.deepEqual(source.notPrincipals, ["*"]);
  }
});

test("the identity rule selects the target's pods by the part-of label, never the whole namespace", () => {
  assert.deepEqual(rule.spec.selector.matchLabels, {
    "app.kubernetes.io/part-of": "netpol-target",
  });
});

test("the identity rule is an ALLOW policy named for the service, in the target namespace", () => {
  assert.equal(rule.metadata.name, "netpol-target--grants");
  assert.equal(rule.metadata.namespace, names.target);
  assert.equal(rule.spec.action, "ALLOW");
});
