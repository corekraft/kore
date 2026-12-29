import { expect, test } from "vitest";
import { type Repository } from "../config/index.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import { declaredApplicationNamespaces } from "./identity-namespaces-support.js";

const reference = {
  reference: {
    namespace: "reference",
    source: "the reference app's namespace in identity-live.ts",
  },
};

const goldenSource = (application: string) =>
  `the golden path delivery of ${application}, from its record in infra/services`;

function repository(
  components: ReturnType<typeof fakeComponent>[],
  environment: Record<string, unknown> = {},
): Repository {
  return {
    ...fakeRepository({
      name: "fixture",
      provider: "managed",
      features: {},
      ...environment,
    }),
    catalog: { components },
  } as unknown as Repository;
}

const agentRuntime = fakeComponent({
  name: "kore-agent-runtime",
  namespace: "agent-runtime-system",
  chart: "apps/agent-runtime/charts/workload",
  featureFlag: "agent-runtime-service",
});

const undercurrentBff = fakeComponent({
  name: "kore-undercurrent-bff",
  namespace: "undercurrent-bff-system",
  chart: "apps/undercurrent/charts/bff",
});

test("an enabled component whose chart lies under an app folder declares its namespace", () => {
  const result = declaredApplicationNamespaces(
    repository([agentRuntime], { features: { "agent-runtime-service": true } }),
    ["agent-runtime"],
    reference,
    [],
  );

  expect(result.declared).toEqual([
    {
      application: "agent-runtime",
      namespace: "agent-runtime-system",
      origin: "catalog",
      source: "component kore-agent-runtime in infra/catalog/components.yaml",
    },
  ]);
});

test("a disabled component adds no namespace, and its app is named as undeclared", () => {
  const result = declaredApplicationNamespaces(
    repository([agentRuntime], {
      features: { "agent-runtime-service": false },
    }),
    ["agent-runtime", "flagger", "reference"],
    reference,
    [],
  );

  expect(result.declared.map(({ namespace }) => namespace)).toEqual([
    "reference",
  ]);
  expect(result.undeclared).toEqual(["agent-runtime", "flagger"]);
});

test("a component whose chart lies outside apps/ adds no namespace to any app", () => {
  const chartOutside = fakeComponent({
    name: "kore-storage",
    namespace: "kore-system",
    chart: "infra/charts/platform-storage",
  });

  const result = declaredApplicationNamespaces(
    repository([chartOutside]),
    ["platform-storage"],
    {},
    [],
  );

  expect(result.declared).toEqual([]);
});

test("the fixed namespace of an app is declared whatever the flags say", () => {
  const result = declaredApplicationNamespaces(
    repository([], { features: {} }),
    ["reference"],
    reference,
    [],
  );

  expect(result.declared).toEqual([
    {
      application: "reference",
      namespace: "reference",
      origin: "reference",
      source: "the reference app's namespace in identity-live.ts",
    },
  ]);
});

test("a golden path record that names the environment declares <app>--<environment> for its folder under apps/", () => {
  const result = declaredApplicationNamespaces(
    repository([], { features: { "undercurrent-delivery": true } }),
    ["undercurrent"],
    {},
    [{ name: "undercurrent", environments: ["fixture", "other"] }],
  );

  expect(result.declared).toEqual([
    {
      application: "undercurrent",
      namespace: "undercurrent--fixture",
      origin: "golden-path",
      source: goldenSource("undercurrent"),
    },
  ]);
  expect(result.leftOut).toEqual([]);
});

test("a golden path record with no spec.environments is delivered to every environment", () => {
  const result = declaredApplicationNamespaces(
    repository([], {}),
    ["delivery-probe"],
    reference,
    [{ name: "delivery-probe" }],
  );

  expect(result.declared).toEqual([
    {
      application: "delivery-probe",
      namespace: "delivery-probe--fixture",
      origin: "golden-path",
      source: goldenSource("delivery-probe"),
    },
  ]);
});

test("a golden path record that the record filter leaves out is left out, and the note names the filter", () => {
  const result = declaredApplicationNamespaces(
    repository([], {}),
    ["reference"],
    reference,
    [{ name: "golden-path-example", environments: ["other"] }],
    ["golden-path-example"],
  );

  expect(result.leftOut).toEqual([
    {
      name: "golden-path-example",
      reason: "app-env-record-filter leaves it out of fixture",
    },
  ]);
  expect(result.declared.map(({ namespace }) => namespace)).toEqual([
    "reference",
  ]);
});

test("a golden path record that the record filter does not leave out is delivered, whatever its environments say", () => {
  const result = declaredApplicationNamespaces(
    repository([], {}),
    ["golden-path-example"],
    {},
    [{ name: "golden-path-example", environments: ["other"] }],
    [],
  );

  expect(result.leftOut).toEqual([]);
  expect(result.declared).toEqual([
    {
      application: "golden-path-example",
      namespace: "golden-path-example--fixture",
      origin: "golden-path",
      source: goldenSource("golden-path-example"),
    },
  ]);
});

test("undercurrent is left out while undercurrent-delivery is off, and its app is named as undeclared", () => {
  const result = declaredApplicationNamespaces(
    repository([], { features: { "undercurrent-delivery": false } }),
    ["undercurrent"],
    {},
    [{ name: "undercurrent", environments: ["fixture"] }],
  );

  expect(result.declared).toEqual([]);
  expect(result.undeclared).toEqual(["undercurrent"]);
  expect(result.leftOut).toEqual([
    { name: "undercurrent", reason: "undercurrent-delivery is off" },
  ]);
});

test("the flag service record is left out while flag-service is off, and needs no folder under apps", () => {
  const result = declaredApplicationNamespaces(
    repository([], { features: { "flag-service": false } }),
    [],
    {},
    [{ name: "flag-service", environments: ["fixture"] }],
  );

  expect(result.leftOut).toEqual([
    { name: "flag-service", reason: "flag-service is off" },
  ]);
  expect(result.failures).not.toContainEqual(
    expect.stringContaining("flag-service is delivered"),
  );
});

test("the flag service record that is delivered with no folder under apps fails and names the folder to add", () => {
  const result = declaredApplicationNamespaces(
    repository([], { features: { "flag-service": true } }),
    [],
    {},
    [{ name: "flag-service", environments: ["fixture"] }],
  );

  expect(result.leftOut).toEqual([]);
  expect(result.failures).toContainEqual(
    expect.stringContaining("flag-service is delivered to fixture"),
  );
});

test("an app with a catalog component and a golden path record declares both namespaces", () => {
  const result = declaredApplicationNamespaces(
    repository([undercurrentBff], {
      features: { "undercurrent-delivery": true },
    }),
    ["undercurrent"],
    {},
    [{ name: "undercurrent", environments: ["fixture"] }],
  );

  expect(result.declared).toEqual([
    {
      application: "undercurrent",
      namespace: "undercurrent-bff-system",
      origin: "catalog",
      source:
        "component kore-undercurrent-bff in infra/catalog/components.yaml",
    },
    {
      application: "undercurrent",
      namespace: "undercurrent--fixture",
      origin: "golden-path",
      source: goldenSource("undercurrent"),
    },
  ]);
});

test("an app delivered by the golden path under suborg tenancy is refused, because its namespace is the organization", () => {
  expect(() =>
    declaredApplicationNamespaces(
      repository([], {
        features: { "undercurrent-delivery": true, "suborg-tenancy": true },
      }),
      ["undercurrent"],
      {},
      [{ name: "undercurrent", environments: ["fixture"] }],
    ),
  ).toThrow(
    "suborg-tenancy is on in environment fixture, so the golden path names the namespace of undercurrent by its organization. Teach this check to read the organization name of each Service record, as the golden-path delivery chart does.",
  );
});

test("a record with no folder under apps/ passes when the list of records not checked yet holds it", () => {
  const result = declaredApplicationNamespaces(
    repository([], {}),
    ["reference"],
    reference,
    [{ name: "delivery-probe", environments: ["fixture"] }],
  );

  expect(result.failures).toEqual([]);
});

test("a delivered record with no folder under apps/ and no place in the list fails, and names the record", () => {
  const result = declaredApplicationNamespaces(
    repository([], {}),
    ["reference"],
    reference,
    [{ name: "new-service", environments: ["fixture"] }],
  );

  expect(result.failures).toEqual([
    'new-service is delivered to fixture, but it has no folder under apps/ and is not in the list "not checked yet" in tools/kore/src/platform/identity-namespaces-support.ts. Add its folder under apps/, or add it to that list with its ticket.',
  ]);
});

test("a record that the record filter leaves out is not checked, so it cannot fail the list", () => {
  const result = declaredApplicationNamespaces(
    repository([], {}),
    ["reference"],
    reference,
    [{ name: "new-service", environments: ["other"] }],
    ["new-service"],
  );

  expect(result.failures).toEqual([]);
  expect(result.leftOut.map(({ name }) => name)).toEqual(["new-service"]);
});

test("an empty list of declared namespaces is a failure that names the environment", () => {
  const result = declaredApplicationNamespaces(
    repository([], { name: "fixture" }),
    ["flagger"],
    {},
    [],
  );

  expect(result.failures).toEqual([
    "No application namespace is declared in environment fixture. Enable an app whose component or delivery record names a namespace, or add the component to infra/catalog/components.yaml.",
  ]);
});

test("a non-empty list of declared namespaces has no failure", () => {
  const result = declaredApplicationNamespaces(
    repository([], {}),
    ["reference"],
    reference,
    [],
  );

  expect(result.failures).toEqual([]);
});
