import { expect, test } from "vitest";
import {
  databaseOperator,
  externalGateway,
  flagOn,
  internalGateway,
  listenerSets,
  renderArgs,
  sharedExternalParent,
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
const internalGatewayNameRefusal =
  "ingress.internalGateway is required while golden-path-ingress-limit is on: set its name and namespace to the internal platform Gateway, or turn golden-path-ingress-limit off; kore passes it while service-listener-sets is on";
const internalGatewayNamespaceRefusal =
  "ingress.internalGateway.namespace is required while golden-path-ingress-limit is on: set it to the namespace of the internal platform Gateway, or turn golden-path-ingress-limit off";
const externalGatewayNameRefusal =
  "ingress.externalGateway.name is required while golden-path-ingress-limit is on: set its name and namespace to the external platform Gateway, or remove ingress.externalGateway";
const externalGatewayNamespaceRefusal =
  "ingress.externalGateway.namespace is required while golden-path-ingress-limit is on: set its name and namespace to the external platform Gateway, or remove ingress.externalGateway";
const sharedGatewayNamespaceRefusal =
  "ingress.sharedGateway.namespace is required while golden-path-ingress-limit is on and service-listener-sets is off: set it to the namespace of the shared platform Gateway, or turn golden-path-ingress-limit off";
const externalParentNameRefusal =
  "ingress.sharedGateway.externalParent.name is required while golden-path-ingress-limit is on: set its name and namespace to the external platform Gateway the shared route names, or remove ingress.sharedGateway.externalParent";
const externalParentNamespaceRefusal =
  "ingress.sharedGateway.externalParent.namespace is required while golden-path-ingress-limit is on: set its name and namespace to the external platform Gateway the shared route names, or remove ingress.sharedGateway.externalParent";

async function refusedByTemplateAndSchema(
  set: string[],
  templateMessage: string,
  schemaPath: string,
): Promise<void> {
  await expect(
    renderArgs(...set, "--skip-schema-validation"),
  ).rejects.toMatchObject({
    stderr: expect.stringContaining(templateMessage),
  });
  await expect(renderArgs(...set)).rejects.toMatchObject({
    stderr: expect.stringContaining(schemaPath),
  });
}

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

const listenerSetsBase = [...workload, ...listenerSets, ...flagOn];
const sharedBase = [...workload, ...flagOn];

test("refuses an empty internal gateway name in the template, and the schema refuses it with the schema on", async () => {
  await refusedByTemplateAndSchema(
    [
      ...listenerSetsBase,
      ...internalGateway,
      "--set",
      "ingress.internalGateway.name=",
    ],
    internalGatewayNameRefusal,
    "at '/ingress/internalGateway/name'",
  );
});

test("refuses an empty internal gateway namespace in the template, and the schema refuses it with the schema on", async () => {
  await refusedByTemplateAndSchema(
    [
      ...listenerSetsBase,
      ...internalGateway,
      "--set",
      "ingress.internalGateway.namespace=",
    ],
    internalGatewayNamespaceRefusal,
    "at '/ingress/internalGateway/namespace'",
  );
});

test("refuses an empty external gateway name in the template, and the schema refuses it with the schema on", async () => {
  await refusedByTemplateAndSchema(
    [
      ...listenerSetsBase,
      ...internalGateway,
      ...externalGateway,
      "--set",
      "ingress.externalGateway.name=",
    ],
    externalGatewayNameRefusal,
    "at '/ingress/externalGateway/name'",
  );
});

test("refuses an empty external gateway namespace in the template, and the schema refuses it with the schema on", async () => {
  await refusedByTemplateAndSchema(
    [
      ...listenerSetsBase,
      ...internalGateway,
      ...externalGateway,
      "--set",
      "ingress.externalGateway.namespace=",
    ],
    externalGatewayNamespaceRefusal,
    "at '/ingress/externalGateway/namespace'",
  );
});

test("refuses an empty shared gateway namespace in the template, and the schema refuses it with the schema on", async () => {
  await refusedByTemplateAndSchema(
    [
      ...sharedBase,
      ...sharedGateway,
      "--set",
      "ingress.sharedGateway.namespace=",
    ],
    sharedGatewayNamespaceRefusal,
    "at '/ingress/sharedGateway/namespace'",
  );
});

test("refuses an empty external parent name in the template, and the schema refuses it with the schema on", async () => {
  await refusedByTemplateAndSchema(
    [
      ...sharedBase,
      ...sharedGateway,
      ...sharedExternalParent,
      "--set",
      "ingress.sharedGateway.externalParent.name=",
    ],
    externalParentNameRefusal,
    "at '/ingress/sharedGateway/externalParent/name'",
  );
});

test("refuses an empty external parent namespace in the template, and the schema refuses it with the schema on", async () => {
  await refusedByTemplateAndSchema(
    [
      ...sharedBase,
      ...sharedGateway,
      ...sharedExternalParent,
      "--set",
      "ingress.sharedGateway.externalParent.namespace=",
    ],
    externalParentNamespaceRefusal,
    "at '/ingress/sharedGateway/externalParent/namespace'",
  );
});
