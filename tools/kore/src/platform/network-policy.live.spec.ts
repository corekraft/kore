import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { loadRepository } from "../config/index.js";
import { ProcessRunner, liveEnvironment } from "../runtime/index.js";
import { Cluster, eventually } from "./gateway-cluster.live.js";
import {
  allowPolicy,
  clientPods,
  connectCommand,
  deleteNamespaceArgs,
  denyPolicy,
  PROBE_PODS,
  pairEnforces,
  pairNamespaces,
  parseConnection,
  probePods,
  renderIdentityRule,
  throwawayNames,
  verdict,
} from "../testing/index.js";
import type {
  Connection,
  Names,
  Pair,
  PairObservation,
  ProbeOptions,
} from "../testing/index.js";

const PAIRS: Pair[] = ["enrolled", "unenrolled"];
const SETTLE_ATTEMPTS = 30;
const SETTLE_INTERVAL_MS = 2000;

const live = {
  concurrency: false,
  skip:
    process.env.KORE_RUN_LIVE !== "1"
      ? "set KORE_RUN_LIVE=1 to opt into a live NetworkPolicy proof"
      : false,
  timeout: 15 * 60 * 1000,
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function referenceProbe(cluster: Cluster): Promise<ProbeOptions> {
  const field = async (path: string): Promise<string> =>
    (
      await cluster.kubectl([
        "--namespace",
        "reference",
        "get",
        "deployment/reference-frontend",
        "--output",
        `jsonpath={.spec.template.spec.containers[0].${path}}`,
      ])
    ).trim();
  const image = await field("image");
  assert.match(image, /@sha256:[0-9a-f]{64}$/, "the reference image is pinned");
  return { image, pullPolicy: await field("imagePullPolicy") };
}

async function attempt(
  cluster: Cluster,
  names: Names,
  pod: string,
): Promise<Connection> {
  const output = await cluster.kubectl([
    "--namespace",
    names.source,
    "exec",
    pod,
    "--",
    ...connectCommand(names.target),
  ]);
  return parseConnection(output);
}

async function settle(
  work: () => Promise<Connection>,
  expected: Connection,
): Promise<Connection> {
  let last = await work();
  for (
    let attemptNumber = 1;
    last !== expected && attemptNumber < SETTLE_ATTEMPTS;
    attemptNumber++
  ) {
    await sleep(SETTLE_INTERVAL_MS);
    last = await work();
  }
  return last;
}

async function observePair(
  cluster: Cluster,
  root: string,
  names: Names,
  pair: Pair,
  options: ProbeOptions,
): Promise<PairObservation> {
  await cluster.apply(pairNamespaces(names, pair));
  await cluster.apply(probePods(names, options, pair));
  await cluster.kubectl([
    "--namespace",
    names.target,
    "wait",
    "--for=condition=Ready",
    `pod/${PROBE_PODS.server}`,
    "--timeout=180s",
  ]);
  await cluster.kubectl([
    "--namespace",
    names.source,
    "wait",
    "--for=condition=Ready",
    ...clientPods(pair).map((pod) => `pod/${pod}`),
    "--timeout=180s",
  ]);
  const baseline = await eventually(
    "the denied client to reach the target before any policy",
    () => attempt(cluster, names, PROBE_PODS.denied),
    (connection) =>
      connection === "connected"
        ? undefined
        : `the connection is ${connection}`,
  );
  const allowedAttempt = () => attempt(cluster, names, PROBE_PODS.allowed);
  const deniedAttempt = () => attempt(cluster, names, PROBE_PODS.denied);
  if (pair === "unenrolled") {
    await cluster.apply([denyPolicy(names)]);
    const denied = await settle(deniedAttempt, "blocked");
    await cluster.apply([allowPolicy(names, pair)]);
    const allowed = await settle(allowedAttempt, "connected");
    return { baseline, denied, allowed };
  }
  await cluster.apply([denyPolicy(names)]);
  const deniedByPolicyAlone = await settle(deniedAttempt, "blocked");
  await cluster.apply([allowPolicy(names, pair)]);
  await cluster.apply([await renderIdentityRule(cluster.runner, root, names)]);
  const connectedFirst = await settle(allowedAttempt, "connected");
  const stranger = await settle(
    () => attempt(cluster, names, PROBE_PODS.stranger),
    "blocked",
  );
  const denied = await settle(deniedAttempt, "blocked");
  const allowed =
    connectedFirst === "connected"
      ? await settle(allowedAttempt, "connected")
      : connectedFirst;
  return { baseline, deniedByPolicyAlone, denied, allowed, stranger };
}

test(
  "the local cluster enforces NetworkPolicy for an enrolled pair and an un-enrolled pair: outside the mesh, default-deny blocks the denied client and an explicit allow lets the allowed client through; inside the mesh, NetworkPolicy and the identity rule together refuse the denied client, and the identity rule refuses a client with no grant that NetworkPolicy admits",
  live,
  async (t) => {
    const suffix = randomBytes(3).toString("hex");
    const repository = await loadRepository(liveEnvironment());
    const cluster = new Cluster(repository, new ProcessRunner());
    const observations = {} as Record<Pair, PairObservation>;
    try {
      const options = await referenceProbe(cluster);
      for (const pair of PAIRS) {
        observations[pair] = await observePair(
          cluster,
          repository.root,
          throwawayNames(suffix, pair),
          pair,
          options,
        );
      }
    } finally {
      await cluster.kubectl(
        deleteNamespaceArgs(
          PAIRS.flatMap((pair) => {
            const names = throwawayNames(suffix, pair);
            return [names.source, names.target];
          }),
        ),
      );
    }
    const outcome = verdict(observations);
    t.diagnostic(
      `verdict: ${outcome}; observations: ${JSON.stringify(observations)}`,
    );
    for (const pair of PAIRS) {
      const expectation =
        pair === "enrolled"
          ? "must have NetworkPolicy and the identity rule together block the denied client, refuse the third client and admit the allowed one. If the third client is admitted, check the AuthorizationPolicy netpol-target--grants and the ambient enrolment of the pair"
          : "must block the denied client and admit the allowed one";
      assert.ok(
        pairEnforces(observations[pair]),
        `the ${pair} pair ${expectation}; observed ${JSON.stringify(observations[pair])}`,
      );
    }
    assert.equal(outcome, "enforced");
  },
);
