import { expect, test } from "vitest";
import type { Component, Repository } from "../config/index.js";
import { deliveryReleaseValues, helmValuesInput } from "./helm-values-input.js";

const releaseValues = {
  "kore-local-tls": ["gateway:\n  port: 8443\n"],
};

const deliveryComponent = {
  name: "kore-config-delivery",
  phase: "configuration",
  namespace: "kore-config-delivery",
  kind: "helm",
  version: "1.0.0",
  ownsCRDs: [],
  dependencies: [],
  timeout: "10m",
  readiness: [],
} satisfies Component;

const otherComponent = {
  ...deliveryComponent,
  name: "kore-image-policy",
} satisfies Component;

const deliveryRepository = {
  chartDelivery: { releaseValues },
} as unknown as Repository;

const repositoryWithoutReleaseValues = {
  chartDelivery: {},
} as unknown as Repository;

const repositoryWithoutChartDelivery = {} as unknown as Repository;

test("gives no release values and passes extra values unchanged for a component that is not kore-config-delivery", () => {
  expect(
    deliveryReleaseValues(deliveryRepository, otherComponent),
  ).toBeUndefined();
  expect(helmValuesInput(deliveryRepository, otherComponent)).toBeUndefined();
  expect(
    helmValuesInput(deliveryRepository, otherComponent, "admin:\n  userKey: a"),
  ).toBe("admin:\n  userKey: a");
});

test("gives no release values and passes extra values unchanged when kore-config-delivery has no release values", () => {
  expect(
    deliveryReleaseValues(repositoryWithoutReleaseValues, deliveryComponent),
  ).toBeUndefined();
  expect(
    deliveryReleaseValues(repositoryWithoutChartDelivery, deliveryComponent),
  ).toBeUndefined();
  expect(
    helmValuesInput(repositoryWithoutReleaseValues, deliveryComponent),
  ).toBeUndefined();
  expect(
    helmValuesInput(repositoryWithoutChartDelivery, deliveryComponent),
  ).toBeUndefined();
  expect(
    helmValuesInput(
      repositoryWithoutReleaseValues,
      deliveryComponent,
      "admin:\n  userKey: a",
    ),
  ).toBe("admin:\n  userKey: a");
});

test("gives kore-config-delivery release values as a JSON object when there are no extra values", () => {
  expect(deliveryReleaseValues(deliveryRepository, deliveryComponent)).toEqual({
    "kore-local-tls": ["gateway:\n  port: 8443\n"],
  });
  expect(helmValuesInput(deliveryRepository, deliveryComponent)).toBe(
    '{"releaseValues":{"kore-local-tls":["gateway:\\n  port: 8443\\n"]}}',
  );
});

test("appends release values after extra values with no final newline", () => {
  expect(
    helmValuesInput(
      deliveryRepository,
      deliveryComponent,
      "admin:\n  userKey: a",
    ),
  ).toBe(
    'admin:\n  userKey: a\nreleaseValues: {"kore-local-tls":["gateway:\\n  port: 8443\\n"]}\n',
  );
});

test("appends release values after extra values that already end in a newline, with no blank line", () => {
  expect(
    helmValuesInput(
      deliveryRepository,
      deliveryComponent,
      "admin:\n  userKey: a\n",
    ),
  ).toBe(
    'admin:\n  userKey: a\nreleaseValues: {"kore-local-tls":["gateway:\\n  port: 8443\\n"]}\n',
  );
});
