import assert from "node:assert/strict";
import { test } from "vitest";
import type { Json } from "./gateway-proof.js";
import {
  allowPolicy,
  connectCommand,
  deleteNamespaceArgs,
  denyPolicy,
  pairEnforces,
  parseConnection,
  pairNamespaces,
  probePods,
  throwawayNames,
  verdict,
} from "./network-policy-proof.js";
import type { PairObservation } from "./network-policy-proof.js";

const options = {
  image: "kore/reference@sha256:" + "a".repeat(64),
  pullPolicy: "Never",
};
const enrolled = throwawayNames("a1b2c3", "enrolled");
const unenrolled = throwawayNames("a1b2c3", "unenrolled");

function get(value: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (node, key) => (node as Record<string, unknown> | undefined)?.[key],
      value,
    );
}

const ofKind = (docs: Json[], kind: string): Json[] =>
  docs.filter((doc) => doc.kind === kind);

const observed = (
  baseline: PairObservation["baseline"],
  denied: PairObservation["denied"],
  allowed: PairObservation["allowed"],
): PairObservation => ({ baseline, denied, allowed });

const enforcing = observed("connected", "blocked", "connected");
const open = observed("connected", "connected", "connected");

test("an enrolled namespace carries the ambient mesh label and an unenrolled one carries none", () => {
  const enrolledLabels = pairNamespaces(enrolled, "enrolled").map((doc) =>
    get(doc, "metadata.labels"),
  );
  assert.deepEqual(enrolledLabels, [
    { "istio.io/dataplane-mode": "ambient" },
    { "istio.io/dataplane-mode": "ambient" },
  ]);
  const unenrolledLabels = pairNamespaces(unenrolled, "unenrolled").map((doc) =>
    get(doc, "metadata.labels"),
  );
  assert.deepEqual(unenrolledLabels, [undefined, undefined]);
});

test("both throwaway namespaces take their names from the run suffix, so two runs never share one", () => {
  const first = throwawayNames("a1b2c3", "enrolled");
  const second = throwawayNames("d4e5f6", "enrolled");
  assert.notEqual(first.source, second.source);
  assert.notEqual(first.target, second.target);
  assert.notEqual(first.source, first.target);
  assert.ok(first.source.includes("a1b2c3"));
  assert.ok(first.target.includes("a1b2c3"));
});

test("the default-deny policy selects every pod of the target namespace and admits no ingress", () => {
  const policy = denyPolicy(enrolled);
  assert.equal(get(policy, "metadata.namespace"), enrolled.target);
  assert.deepEqual(get(policy, "spec.podSelector"), {});
  assert.deepEqual(get(policy, "spec.policyTypes"), ["Ingress"]);
  assert.equal(get(policy, "spec.ingress"), undefined);
});

test("the allow policy admits only the client-labelled pod of the source namespace on the server port", () => {
  const policy = allowPolicy(enrolled);
  assert.equal(get(policy, "metadata.namespace"), enrolled.target);
  assert.deepEqual(get(policy, "spec.ingress"), [
    {
      from: [
        {
          namespaceSelector: {
            matchLabels: { "kubernetes.io/metadata.name": enrolled.source },
          },
          podSelector: { matchLabels: { "netpol-role": "client" } },
        },
      ],
      ports: [{ protocol: "TCP", port: 8080 }],
    },
  ]);
});

test("the server and both client pods run the pinned image without root and without privilege escalation", () => {
  const pods = ofKind(probePods(enrolled, options), "Pod");
  assert.equal(pods.length, 3);
  for (const pod of pods) {
    assert.equal(get(pod, "spec.containers.0.image"), options.image);
    assert.equal(get(pod, "spec.securityContext.runAsNonRoot"), true);
    assert.equal(
      get(pod, "spec.containers.0.securityContext.allowPrivilegeEscalation"),
      false,
    );
  }
});

test("only the allowed client carries the role label, so the denied client matches no allow rule", () => {
  const pods = ofKind(probePods(enrolled, options), "Pod");
  const labelled = pods.filter(
    (pod) => get(pod, "metadata.labels.netpol-role") === "client",
  );
  assert.deepEqual(
    labelled.map((pod) => get(pod, "metadata.name")),
    ["client-allowed"],
  );
  assert.equal(get(labelled[0], "metadata.namespace"), enrolled.source);
});

test("the connect probe dials the target's Service by its cluster name from the source namespace", () => {
  const command = connectCommand(enrolled.target);
  assert.deepEqual(command.slice(0, 2), ["node", "-e"]);
  assert.ok(
    command
      .join(" ")
      .includes(`netpol-target.${enrolled.target}.svc.cluster.local`),
  );
});

test("a connected socket reads as connected, a dropped or refused one as blocked, and anything else as an error", () => {
  assert.equal(parseConnection("connected\n"), "connected");
  assert.equal(parseConnection("timeout\n"), "blocked");
  assert.equal(parseConnection("ECONNREFUSED\n"), "blocked");
  assert.equal(parseConnection("ENOTFOUND\n"), "error");
});

test("a pair enforces only when the denied client is blocked and the allowed client connects", () => {
  assert.equal(pairEnforces(enforcing), true);
  assert.equal(pairEnforces(open), false);
  assert.equal(
    pairEnforces(observed("connected", "blocked", "blocked")),
    false,
  );
});

test("the verdict is enforced when every pair blocks the denied client and admits the allowed one", () => {
  assert.equal(
    verdict({ enrolled: enforcing, unenrolled: enforcing }),
    "enforced",
  );
});

test("the verdict is not enforced when no pair blocks the denied client", () => {
  assert.equal(verdict({ enrolled: open, unenrolled: open }), "not enforced");
});

test("the verdict is mixed when only one pair blocks the denied client", () => {
  assert.equal(verdict({ enrolled: enforcing, unenrolled: open }), "mixed");
});

test("the cleanup deletes both namespaces of both pairs without waiting, and ignores ones already gone", () => {
  const args = deleteNamespaceArgs([
    enrolled.source,
    enrolled.target,
    unenrolled.source,
    unenrolled.target,
  ]);
  assert.deepEqual(args.slice(0, 2), ["delete", "namespace"]);
  for (const name of [
    enrolled.source,
    enrolled.target,
    unenrolled.source,
    unenrolled.target,
  ]) {
    assert.ok(args.includes(name), `${name} must be deleted`);
  }
  assert.ok(args.includes("--ignore-not-found"));
  assert.ok(args.includes("--wait=false"));
});
