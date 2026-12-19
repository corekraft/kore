import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import {
  helmTemplateArgs,
  withAbsoluteChart,
} from "../../src/platform/index.js";
import { yamlDocuments } from "../../src/testing/index.js";

const conditionFlag = "platform-secrets-namespace-condition";

const storeWithoutConditions = `apiVersion: external-secrets.io/v1
kind: ClusterSecretStore
metadata:
  name: platform-secrets
spec:
  provider:
    kubernetes:
      remoteNamespace: kore-secret-source
      server:
        url: https://kubernetes.default.svc
        caProvider: {type: ConfigMap, name: kube-root-ca.crt, key: ca.crt, namespace: kore-secret-source}
      auth:
        serviceAccount:
          name: external-secrets
          namespace: external-secrets


`;

const expectedConditions = [
  { namespaces: ["reference"] },
  { namespaceRegexes: ["^kore-proof-[0-9a-f]{6}$"] },
  {
    namespaceSelector: {
      matchExpressions: [
        { key: "platform.kore.dev/organization", operator: "Exists" },
      ],
    },
  },
];

function withFlag(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        [conditionFlag]: on,
      },
    },
  };
}

function renderPlatformConfig(repository: Repository): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  return execFileSync(
    "helm",
    [
      ...withAbsoluteChart(
        repository,
        component,
        helmTemplateArgs(repository, component),
      ),
    ],
    {
      cwd: repository.root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
}

function platformSecretsStore(rendered: string): string {
  const documents = rendered.split(/^---$/m);
  const store = documents.find(
    (document) =>
      /^kind: ClusterSecretStore$/m.test(document) &&
      /^  name: platform-secrets$/m.test(document),
  );
  if (store === undefined) {
    throw new Error(
      "the platform-config render has no ClusterSecretStore named platform-secrets: check that secret-store.yaml renders with the environment's secrets.storeName",
    );
  }
  return store.replace(/^\n*# Source: .*\n/m, "");
}

type Condition = {
  namespaces?: string[];
  namespaceRegexes?: string[];
  namespaceSelector?: {
    matchExpressions?: { key: string; operator: string }[];
  };
};

function selectorAdmits(
  selector: Condition["namespaceSelector"],
  labels: Record<string, string>,
): boolean {
  const expressions = selector?.matchExpressions ?? [];
  return (
    expressions.length > 0 &&
    expressions.every(
      (expression) =>
        expression.operator === "Exists" && expression.key in labels,
    )
  );
}

function admits(
  conditions: Condition[],
  namespace: string,
  labels: Record<string, string> = {},
): boolean {
  return conditions.some(
    (condition) =>
      (condition.namespaces ?? []).includes(namespace) ||
      (condition.namespaceRegexes ?? []).some((pattern) =>
        new RegExp(pattern).test(namespace),
      ) ||
      selectorAdmits(condition.namespaceSelector, labels),
  );
}

test("with the condition flag off the platform-secrets store renders the same bytes as before the flag", async () => {
  const store = platformSecretsStore(
    renderPlatformConfig(withFlag(await loadRepository("nonprod"), false)),
  );
  expect(store).toBe(storeWithoutConditions);
});

test("with the condition flag on the store names the reference namespace, the proof namespaces and the organization-labelled app namespaces", async () => {
  const [store] = await yamlDocuments(
    platformSecretsStore(
      renderPlatformConfig(withFlag(await loadRepository("nonprod"), true)),
    ),
  );
  const spec = (
    store as { spec: { conditions: Condition[]; provider: unknown } }
  ).spec;
  expect(spec.conditions).toEqual(expectedConditions);
});

test("with the condition flag on, only the conditions change: the provider stays as it is", async () => {
  const off = await yamlDocuments(
    platformSecretsStore(
      renderPlatformConfig(withFlag(await loadRepository("nonprod"), false)),
    ),
  );
  const on = await yamlDocuments(
    platformSecretsStore(
      renderPlatformConfig(withFlag(await loadRepository("nonprod"), true)),
    ),
  );
  expect((on[0] as { spec: { provider: unknown } }).spec.provider).toEqual(
    (off[0] as { spec: { provider: unknown } }).spec.provider,
  );
});

test("a namespace outside the condition has no right to read the platform-secrets store", async () => {
  const [store] = await yamlDocuments(
    platformSecretsStore(
      renderPlatformConfig(withFlag(await loadRepository("nonprod"), true)),
    ),
  );
  const conditions = (store as { spec: { conditions: Condition[] } }).spec
    .conditions;
  expect(conditions).toBeDefined();
  expect(admits(conditions, "intruder")).toBe(false);
  expect(admits(conditions, "kore-proof-1a2b3c-x")).toBe(false);
  expect(admits(conditions, "intruder", { team: "x" })).toBe(false);
});

test("a delivered app namespace that carries its organization label, and the reference namespace, can read the store", async () => {
  const [store] = await yamlDocuments(
    platformSecretsStore(
      renderPlatformConfig(withFlag(await loadRepository("nonprod"), true)),
    ),
  );
  const conditions = (store as { spec: { conditions: Condition[] } }).spec
    .conditions;
  expect(admits(conditions, "reference")).toBe(true);
  expect(admits(conditions, "kore-proof-1a2b3c")).toBe(true);
  expect(
    admits(conditions, "undercurrent--nonprod", {
      "platform.kore.dev/organization": "platform",
    }),
  ).toBe(true);
});
