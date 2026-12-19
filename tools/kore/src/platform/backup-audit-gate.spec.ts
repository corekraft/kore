import { expect, test } from "vitest";
import type { Repository } from "../config/index.js";
import { evaluateReadiness } from "./readiness-manifest.js";
import type { ComponentStatus } from "./status.js";

const now = new Date("2026-12-18T00:00:00Z");

const repository = {
  environment: { name: "vps", kubeContext: "vps-context" },
  catalog: { components: [] },
  readiness: {
    version: 1,
    requirements: [
      {
        name: "gateway serves traffic",
        step: 1,
        capability: "ingress",
        components: ["gateway"],
      },
    ],
  },
} as unknown as Repository;

const gateway = {
  name: "gateway",
  namespace: "gateway",
  status: "ready",
  detail: "gateway is up",
} as unknown as ComponentStatus;

const degradedFreshness = {
  name: "backup-freshness",
  namespace: "cluster",
  status: "degraded",
  detail: "leads has no success recorded",
} as unknown as ComponentStatus;

test("a degraded backup-freshness row leaves the admission gate result unchanged", () => {
  const without = evaluateReadiness(repository, [gateway], now);
  const withRow = evaluateReadiness(
    repository,
    [gateway, degradedFreshness],
    now,
  );

  expect(withRow).toEqual(without);
  expect(withRow.state).toBe("open");
});

test("a degraded component still closes the admission gate", () => {
  const degradedGateway = { ...gateway, status: "degraded" } as ComponentStatus;

  const evidence = evaluateReadiness(
    repository,
    [degradedGateway, degradedFreshness],
    now,
  );

  expect(evidence.state).toBe("closed");
  expect(evidence.failures).toEqual([
    {
      requirement: "gateway serves traffic",
      name: "gateway",
      status: "degraded",
      detail: "gateway is up",
    },
  ]);
});
