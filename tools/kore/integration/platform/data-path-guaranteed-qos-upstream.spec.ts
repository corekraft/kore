import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import {
  containerNamed,
  containersOf,
  documents,
  guaranteed,
  overlays,
  podSpecOf,
  renderComponent,
  withQos,
} from "./data-path-qos-support.js";

const run = test.runIf(process.env["KORE_CHECK_UPSTREAM_CHARTS"] === "1");

const NETWORK_TIMEOUT_MS = 120_000;

run(
  "flag off: the policy controller keeps the chart's own sizes, and the cleanup Job none",
  async () => {
    const repository = withQos(await loadRepository("local"), false);
    const docs = documents(renderComponent(repository, "policy-controller"));
    const webhook = containersOf(
      podSpecOf(docs, "Deployment", "policy-controller-webhook"),
    );
    assert.deepEqual(containerNamed(webhook, "policy-controller-webhook"), {
      name: "policy-controller-webhook",
      requests: { cpu: "100m", memory: "128Mi" },
      limits: { cpu: "200m", memory: "512Mi" },
    });
    assert.equal(guaranteed(webhook), false);
    const cleanup = containersOf(podSpecOf(docs, "Job", "leases-cleanup"));
    assert.equal(guaranteed(cleanup), false);
  },
  NETWORK_TIMEOUT_MS,
);

run(
  "flag on: the webhook and the leases-cleanup Job each request their limit, so their pods are Guaranteed",
  async () => {
    for (const name of overlays) {
      const repository = withQos(await loadRepository(name), true);
      const docs = documents(renderComponent(repository, "policy-controller"));
      const webhook = containersOf(
        podSpecOf(docs, "Deployment", "policy-controller-webhook"),
      );
      assert.ok(
        guaranteed(webhook),
        `${name} webhook: ${JSON.stringify(webhook)}`,
      );
      const cleanup = containersOf(podSpecOf(docs, "Job", "leases-cleanup"));
      assert.ok(
        guaranteed(cleanup),
        `${name} cleanup: ${JSON.stringify(cleanup)}`,
      );
    }
  },
  NETWORK_TIMEOUT_MS,
);
