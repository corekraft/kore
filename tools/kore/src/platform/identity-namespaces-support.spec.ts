import { beforeAll, expect, test } from "vitest";
import { loadRepository, type Repository } from "../config/index.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import { declaredApplicationNamespaces } from "./identity-namespaces-support.js";

const reference = {
  reference: {
    namespace: "reference",
    source: "the reference app's namespace in identity-live.ts",
  },
};

function repository(
  components: ReturnType<typeof fakeComponent>[],
  environment: Record<string, unknown> = {},
): Repository {
  return {
    ...fakeRepository({ name: "local", features: {}, ...environment }),
    catalog: { components },
  } as unknown as Repository;
}

const agentRuntime = fakeComponent({
  name: "kore-agent-runtime",
  namespace: "agent-runtime--nonprod",
  chart: "apps/agent-runtime/charts/workload",
  featureFlag: "agent-runtime-service",
});

test("an enabled component whose chart lies under an app folder declares its namespace", () => {
  const result = declaredApplicationNamespaces(
    repository([agentRuntime], { features: { "agent-runtime-service": true } }),
    ["agent-runtime"],
    reference,
  );

  expect(result.declared).toEqual([
    {
      application: "agent-runtime",
      namespace: "agent-runtime--nonprod",
      source: "component kore-agent-runtime in infra/catalog/components.yaml",
    },
  ]);
});

test("a disabled component adds no namespace, and its app is named as undeclared", () => {
  const result = declaredApplicationNamespaces(
    repository([agentRuntime], {
      features: { "agent-runtime-service": false },
    }),
    ["agent-runtime"],
    reference,
  );

  expect(result.declared).toEqual([]);
  expect(result.undeclared).toEqual(["agent-runtime"]);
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
  );

  expect(result.declared).toEqual([]);
});

test("the fixed namespace of an app is declared whatever the flags say", () => {
  const result = declaredApplicationNamespaces(
    repository([], { features: {} }),
    ["reference"],
    reference,
  );

  expect(result.declared).toEqual([
    {
      application: "reference",
      namespace: "reference",
      source: "the reference app's namespace in identity-live.ts",
    },
  ]);
});

test("an app delivered by the golden path declares <app>--<environment> while its gate is on", () => {
  const result = declaredApplicationNamespaces(
    repository([], {
      name: "nonprod",
      features: { "undercurrent-delivery": true },
    }),
    ["undercurrent"],
    {},
  );

  expect(result.declared).toEqual([
    {
      application: "undercurrent",
      namespace: "undercurrent--nonprod",
      source:
        "the golden path delivery of undercurrent, gated by undercurrent-delivery",
    },
  ]);
});

test("an app delivered by the golden path declares no namespace while its gate is off", () => {
  const result = declaredApplicationNamespaces(
    repository([], {
      name: "nonprod",
      features: { "undercurrent-delivery": false },
    }),
    ["undercurrent"],
    {},
  );

  expect(result.declared).toEqual([]);
  expect(result.undeclared).toEqual(["undercurrent"]);
});

test("an app delivered by the golden path under suborg tenancy is refused, because its namespace is the organization", () => {
  expect(() =>
    declaredApplicationNamespaces(
      repository([], {
        name: "nonprod",
        features: { "undercurrent-delivery": true, "suborg-tenancy": true },
      }),
      ["undercurrent"],
      {},
    ),
  ).toThrow(
    "suborg-tenancy is on in environment nonprod, so the golden path names the namespace of undercurrent by its organization. Teach this check to read the organization name of each Service record, as the golden-path delivery chart does.",
  );
});

test("an empty list of declared namespaces is a failure that names the environment", () => {
  const result = declaredApplicationNamespaces(
    repository([], { name: "local" }),
    ["flagger"],
    {},
  );

  expect(result.failures).toEqual([
    "No application namespace is declared in environment local. Enable an app whose component or delivery record names a namespace, or add the component to infra/catalog/components.yaml.",
  ]);
});

test("a non-empty list of declared namespaces has no failure", () => {
  const result = declaredApplicationNamespaces(
    repository([], {}),
    ["reference"],
    reference,
  );

  expect(result.failures).toEqual([]);
});

test("every folder with no declaration is named, so a reader sees what is not enrolled", () => {
  const result = declaredApplicationNamespaces(
    repository([agentRuntime], {
      features: { "agent-runtime-service": false },
    }),
    ["agent-runtime", "flagger", "reference"],
    reference,
  );

  expect(result.undeclared).toEqual(["agent-runtime", "flagger"]);
});

let real: Repository;

beforeAll(async () => {
  real = await loadRepository("local");
});

test("the real catalog and the real local environment declare the reference namespace and the undercurrent namespace, and name each app with none", () => {
  const result = declaredApplicationNamespaces(
    real,
    [
      "agent-runtime",
      "credential-provider",
      "flagger",
      "grants",
      "lanes",
      "reference",
      "undercurrent",
    ],
    reference,
  );

  expect(result.declared.map(({ namespace }) => namespace)).toEqual([
    "reference",
    "undercurrent--local",
  ]);
  expect(result.undeclared).toEqual([
    "agent-runtime",
    "credential-provider",
    "flagger",
    "grants",
    "lanes",
  ]);
});

test("the real local environment copied with undercurrent-delivery off declares only the reference namespace", () => {
  const nightly = {
    ...real,
    environment: {
      ...real.environment,
      features: {
        ...real.environment.features,
        "undercurrent-delivery": false,
      },
    },
  };

  const result = declaredApplicationNamespaces(
    nightly,
    ["agent-runtime", "reference", "undercurrent"],
    reference,
  );

  expect(result.declared.map(({ namespace }) => namespace)).toEqual([
    "reference",
  ]);
});
