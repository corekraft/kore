import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import type { AddressInfo, Socket } from "node:net";
import { runInNewContext } from "node:vm";
import { test, vi } from "vitest";
import {
  allowPolicy,
  connectCommand,
  deleteNamespaceArgs,
  denyPolicy,
  grantOf,
  pairNamespaces,
  parseConnection,
  probePods,
  throwawayNames,
  verdict,
} from "./network-policy-proof.js";
import { pairEnforces } from "./network-policy-pair.js";
import type { PairObservation } from "./network-policy-pair.js";
import type { Json, Pair } from "./network-policy-proof.js";

vi.mock("./network-policy-pair.js", () => ({ pairEnforces: vi.fn() }));

const options = {
  image: "kore/reference@sha256:" + "a".repeat(64),
  pullPolicy: "Never",
};
const enrolled = throwawayNames("a1b2c3", "enrolled");
const unenrolled = throwawayNames("a1b2c3", "unenrolled");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function get(value: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (node, key) => (isRecord(node) ? node[key] : undefined),
      value,
    );
}

const podsOf = (names: typeof enrolled, pair: Pair): Json[] =>
  probePods(names, options, pair).filter((doc) => doc.kind === "Pod");

const podNamed = (pods: Json[], name: string): Json | undefined =>
  pods.find((pod) => get(pod, "metadata.name") === name);

const labelsOf = (pod: Json | undefined): Record<string, unknown> =>
  (get(pod, "metadata.labels") ?? {}) as Record<string, unknown>;

const observed = (
  baseline: PairObservation["baseline"],
  denied: PairObservation["denied"],
  allowed: PairObservation["allowed"],
): PairObservation => ({ baseline, denied, allowed });

const enforcing = observed("connected", "blocked", "connected");
const open = observed("connected", "connected", "connected");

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
  assert.deepEqual(get(allowPolicy(enrolled, "unenrolled"), "spec.ingress"), [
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

test("the enrolled allow policy admits the HBONE port 15008 from the same source as the server port", () => {
  const ingress = get(allowPolicy(enrolled, "enrolled"), "spec.ingress") as {
    from: unknown;
    ports: unknown;
  }[];
  assert.deepEqual(ingress[0]!.from, [
    {
      namespaceSelector: {
        matchLabels: { "kubernetes.io/metadata.name": enrolled.source },
      },
      podSelector: { matchLabels: { "netpol-role": "client" } },
    },
  ]);
  assert.deepEqual(ingress[0]!.ports, [
    { protocol: "TCP", port: 8080 },
    { protocol: "TCP", port: 15008 },
  ]);
});

test("the server and both client pods of an unenrolled pair run the pinned image without root and without privilege escalation", () => {
  const pods = podsOf(enrolled, "unenrolled");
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

test("an enrolled pair adds a third client, and every one of its pods runs the pinned image without root and without privilege escalation", () => {
  const pods = podsOf(enrolled, "enrolled");
  assert.equal(pods.length, 4);
  for (const pod of pods) {
    assert.equal(get(pod, "spec.containers.0.image"), options.image);
    assert.equal(get(pod, "spec.securityContext.runAsNonRoot"), true);
    assert.equal(
      get(pod, "spec.containers.0.securityContext.allowPrivilegeEscalation"),
      false,
    );
  }
});

test("only the allowed client of an unenrolled pair carries the role label, so the denied client matches no allow rule", () => {
  const labelled = podsOf(enrolled, "unenrolled").filter(
    (pod) => get(pod, "metadata.labels.netpol-role") === "client",
  );
  assert.deepEqual(
    labelled.map((pod) => get(pod, "metadata.name")),
    ["client-allowed"],
  );
  assert.equal(get(labelled[0], "metadata.namespace"), enrolled.source);
});

test("in an enrolled pair the allowed and the third client carry the role label, and the denied client carries none", () => {
  const labelled = podsOf(enrolled, "enrolled").filter(
    (pod) => get(pod, "metadata.labels.netpol-role") === "client",
  );
  assert.deepEqual(
    labelled.map((pod) => get(pod, "metadata.name")),
    ["client-allowed", "client-stranger"],
  );
});

test("the identity rule grants the allowed client's account, and the third client and the denied client hold no granted account", () => {
  const pods = podsOf(enrolled, "enrolled");
  assert.equal(grantOf(enrolled), `${enrolled.source}/netpol-allowed`);
  assert.equal(
    get(podNamed(pods, "client-allowed"), "spec.serviceAccountName"),
    "netpol-allowed",
  );
  assert.equal(
    get(podNamed(pods, "client-stranger"), "spec.serviceAccountName"),
    "netpol-stranger",
  );
  assert.equal(
    get(podNamed(pods, "client-denied"), "spec.serviceAccountName"),
    undefined,
  );
});

test("the server pod of an enrolled pair carries the part-of label that the identity rule selects, and an unenrolled one carries none", () => {
  assert.equal(
    labelsOf(podNamed(podsOf(enrolled, "enrolled"), "netpol-target"))[
      "app.kubernetes.io/part-of"
    ],
    "netpol-target",
  );
  assert.equal(
    labelsOf(podNamed(podsOf(enrolled, "unenrolled"), "netpol-target"))[
      "app.kubernetes.io/part-of"
    ],
    undefined,
  );
});

test("an enrolled pair creates its two service accounts in the source namespace before its pods", () => {
  const docs = probePods(enrolled, options, "enrolled");
  assert.deepEqual(
    docs
      .slice(0, 2)
      .map((doc) => [
        get(doc, "kind"),
        get(doc, "metadata.name"),
        get(doc, "metadata.namespace"),
      ]),
    [
      ["ServiceAccount", "netpol-allowed", enrolled.source],
      ["ServiceAccount", "netpol-stranger", enrolled.source],
    ],
  );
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

const PROBE_TARGET = "probe";
const PROBE_PORT = 8080;

async function probeAgainst(serve: (socket: Socket) => void): Promise<string> {
  const server = createServer(serve);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = server.address() as AddressInfo;
    const script = connectCommand(PROBE_TARGET)[2]!;
    const local = script
      .split(JSON.stringify(`netpol-target.${PROBE_TARGET}.svc.cluster.local`))
      .join(JSON.stringify("127.0.0.1"))
      .split(`port: ${PROBE_PORT}`)
      .join(`port: ${port}`);
    return await new Promise<string>((resolve) => {
      runInNewContext(local, {
        require: createRequire(import.meta.url),
        console: { log: (word: unknown) => resolve(String(word)) },
      });
    });
  } finally {
    server.close();
  }
}

test("the connect probe sends a request and reads the answer of the target", async () => {
  const word = await probeAgainst((socket) =>
    socket.once("data", () =>
      socket.end("HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok"),
    ),
  );
  assert.equal(word, "connected");
});

test("the connect probe reads a close with no answer as blocked", async () => {
  const word = await probeAgainst((socket) =>
    socket.once("data", () => socket.end()),
  );
  assert.equal(word, "blocked");
});

test("a connected socket reads as connected, a dropped, refused or reset one as blocked, and anything else as an error", () => {
  assert.equal(parseConnection("connected\n"), "connected");
  assert.equal(parseConnection("timeout\n"), "blocked");
  assert.equal(parseConnection("ECONNREFUSED\n"), "blocked");
  assert.equal(parseConnection("ECONNRESET\n"), "blocked");
  assert.equal(parseConnection("blocked\n"), "blocked");
  assert.equal(parseConnection("ENOTFOUND\n"), "error");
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
