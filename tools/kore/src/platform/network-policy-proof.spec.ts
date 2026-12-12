import assert from "node:assert/strict";
import { test, vi } from "vitest";
import type { Json } from "./gateway-proof.js";
import {
  allowPolicy,
  connectCommand,
  deleteNamespaceArgs,
  denyPolicy,
  pairNamespaces,
  parseConnection,
  probePods,
  throwawayNames,
  verdict,
} from "./network-policy-proof.js";
import { pairEnforces } from "./network-policy-pair.js";
import type { PairObservation } from "./network-policy-pair.js";

vi.mock("./network-policy-pair.js", () => ({ pairEnforces: vi.fn() }));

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

const podsOf = (names: typeof enrolled): Json[] =>
  probePods(names, options).filter((doc) => doc.kind === "Pod");

const observed = (
  baseline: PairObservation["baseline"],
  denied: PairObservation["denied"],
  allowed: PairObservation["allowed"],
): PairObservation => ({ baseline, denied, allowed });

const enforcing = observed("connected", "blocked", "connected");
const open = observed("connected", "connected", "connected");
const brokenBaseline = observed("blocked", "blocked", "connected");

test("an enrolled namespace carries the ambient mesh label and an unenrolled one carries none", () => {
  assert.deepEqual(
    pairNamespaces(enrolled, "enrolled").map((doc) =>
      get(doc, "metadata.labels"),
    ),
    [
      { "istio.io/dataplane-mode": "ambient" },
      { "istio.io/dataplane-mode": "ambient" },
    ],
  );
  assert.deepEqual(
    pairNamespaces(unenrolled, "unenrolled").map((doc) =>
      get(doc, "metadata.labels"),
    ),
    [undefined, undefined],
  );
});

test("both throwaway namespaces take their names from the run suffix, so two runs never share one", () => {
  const second = throwawayNames("d4e5f6", "enrolled");
  assert.notEqual(enrolled.source, second.source);
  assert.notEqual(enrolled.target, second.target);
  assert.notEqual(enrolled.source, enrolled.target);
});

test("the default-deny policy selects every pod of the target namespace and admits no ingress", () => {
  const policy = denyPolicy(enrolled);
  assert.equal(get(policy, "metadata.namespace"), enrolled.target);
  assert.deepEqual(get(policy, "spec.podSelector"), {});
  assert.deepEqual(get(policy, "spec.policyTypes"), ["Ingress"]);
  assert.equal(get(policy, "spec.ingress"), undefined);
});

test("the allow policy admits only the client-labelled pod of the source namespace on the server port", () => {
  assert.deepEqual(get(allowPolicy(enrolled), "spec.ingress"), [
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
  const pods = podsOf(enrolled);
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
  const labelled = podsOf(enrolled).filter(
    (pod) => get(pod, "metadata.labels.netpol-role") === "client",
  );
  assert.deepEqual(
    labelled.map((pod) => get(pod, "metadata.name")),
    ["client-allowed"],
  );
  assert.equal(get(labelled[0], "metadata.namespace"), enrolled.source);
});

test("the connect probe dials the target's Service by its cluster name", () => {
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

test("the verdict asks the pair check about each pair's observation", () => {
  vi.mocked(pairEnforces).mockReturnValue(false);
  verdict({ enrolled: enforcing, unenrolled: open });
  assert.deepEqual(
    vi.mocked(pairEnforces).mock.calls.map((call) => call[0]),
    [enforcing, open],
  );
});

test("the verdict is enforced when every pair's check passes", () => {
  vi.mocked(pairEnforces).mockReturnValue(true);
  assert.equal(
    verdict({ enrolled: enforcing, unenrolled: enforcing }),
    "enforced",
  );
});

test("the verdict is not enforced when no pair's check passes", () => {
  vi.mocked(pairEnforces).mockReturnValue(false);
  assert.equal(verdict({ enrolled: open, unenrolled: open }), "not enforced");
});

test("the verdict is mixed when only some pairs pass", () => {
  vi.mocked(pairEnforces).mockImplementation(
    (observation) => observation === enforcing,
  );
  assert.equal(verdict({ enrolled: enforcing, unenrolled: open }), "mixed");
});

test("a pair with a blocked baseline never counts toward an enforced verdict", () => {
  vi.mocked(pairEnforces).mockImplementation(
    (observation) => observation === enforcing,
  );
  assert.equal(
    verdict({ enrolled: enforcing, unenrolled: brokenBaseline }),
    "mixed",
  );
  assert.equal(
    verdict({ enrolled: brokenBaseline, unenrolled: brokenBaseline }),
    "not enforced",
  );
});

test("the cleanup deletes every named namespace without waiting, and ignores ones already gone", () => {
  const names = [
    enrolled.source,
    enrolled.target,
    unenrolled.source,
    unenrolled.target,
  ];
  const args = deleteNamespaceArgs(names);
  assert.deepEqual(args.slice(0, 2), ["delete", "namespace"]);
  for (const name of names) {
    assert.ok(args.includes(name), `${name} must be deleted`);
  }
  assert.ok(args.includes("--ignore-not-found"));
  assert.ok(args.includes("--wait=false"));
});
