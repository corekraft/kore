import { expect, test } from "vitest";
import {
  databaseOperator,
  flagOn,
  listenerSets,
  renderArgs,
  sharedGateway,
  workload,
} from "./golden-path-ingress-limit-support.js";

const sharedGatewayRefusal =
  "ingress.sharedGateway is required while golden-path-ingress-limit is on and service-listener-sets is off: set its name and namespace to the shared platform Gateway, or turn golden-path-ingress-limit off; kore passes it while platform-shared-gateway is on";
const internalGatewayRefusal =
  "ingress.internalGateway is required while service-listener-sets is on: set its name and namespace to the internal platform Gateway";
const databaseOperatorNamespaceRefusal =
  "ingress.databaseOperator.namespace is required while golden-path-ingress-limit is on: set it to the namespace of the database operator, or turn golden-path-ingress-limit off; kore passes it while golden-path-ingress-limit is on";
const databasePodLabelRefusal =
  "ingress.databaseOperator.podLabel is required while golden-path-ingress-limit is on: set it to the label that names the cluster of each database pod, or turn golden-path-ingress-limit off; kore passes it while golden-path-ingress-limit is on";

test("with golden-path-ingress-limit on and service-listener-sets off, the render is refused when no shared gateway is set, naming the value to set", async () => {
  await expect(renderArgs(...workload, ...flagOn)).rejects.toMatchObject({
    stderr: expect.stringContaining(sharedGatewayRefusal),
  });
});

test("with golden-path-ingress-limit on and service-listener-sets on, the render is refused when no internal gateway is set, naming the value to set", async () => {
  await expect(
    renderArgs(...workload, ...listenerSets, ...flagOn),
  ).rejects.toMatchObject({
    stderr: expect.stringContaining(internalGatewayRefusal),
  });
});

test("with golden-path-ingress-limit on and no database operator values, the render is refused, naming the namespace value to set", async () => {
  await expect(
    renderArgs(
      ...workload,
      ...sharedGateway,
      "--set",
      "features.golden-path-ingress-limit=true",
    ),
  ).rejects.toMatchObject({
    stderr: expect.stringContaining(databaseOperatorNamespaceRefusal),
  });
});

test("with golden-path-ingress-limit on and an empty database operator namespace, the render is refused, naming the namespace value to set", async () => {
  await expect(
    renderArgs(
      ...workload,
      ...sharedGateway,
      ...flagOn,
      ...databaseOperator("", "cnpg.io/cluster"),
    ),
  ).rejects.toMatchObject({
    stderr: expect.stringContaining(databaseOperatorNamespaceRefusal),
  });
});

test("with golden-path-ingress-limit on and an empty database pod label, the render is refused, naming the pod label value to set", async () => {
  await expect(
    renderArgs(
      ...workload,
      ...sharedGateway,
      ...flagOn,
      ...databaseOperator("cnpg-system", ""),
    ),
  ).rejects.toMatchObject({
    stderr: expect.stringContaining(databasePodLabelRefusal),
  });
});
