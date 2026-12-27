import assert from "node:assert/strict";
import { parseAllDocuments } from "yaml";
import { test } from "vitest";
import {
  loadRepository,
  type Repository,
} from "../../src/config/index.js";
import { render } from "./gateway-service-support.js";

const routeFlag = "flag-service-gateway-route";
const routeRequires = [
  "flag-service",
  "external-gateway",
  "external-gateway-static-listener",
  "platform-shared-gateway",
];
const environments = ["nonprod", "prod"];

interface Document {
  kind?: string;
  metadata?: { name?: string; namespace?: string; labels?: Record<string, string> };
  spec?: {
    parentRefs?: Array<Record<string, string>>;
    hostnames?: string[];
    rules?: Array<{ matches?: unknown[]; backendRefs?: unknown[] }>;
    listeners?: Array<{ name?: string; hostname?: string }>;
  };
}

function withFeatures(
  repository: Repository,
  features: Record<string, boolean>,
): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, ...features },
    },
  };
}

function withoutFlag(repository: Repository, name: string): Repository {
  const features = { ...repository.environment.features };
  delete features[name];
  return { ...repository, environment: { ...repository.environment, features } };
}

function documents(output: string): Document[] {
  return parseAllDocuments(output)
    .map((document) => document.toJS() as Document | null)
    .filter((document): document is Document => document !== null);
}

function documentNamed(
  output: string,
  kind: string,
  name: string,
): Document | undefined {
  return documents(output).find(
    (document) =>
      document.kind === kind && document.metadata?.name === name,
  );
}

function externalListenerHostname(output: string): string {
  const gateway = documentNamed(output, "Gateway", "kore-gateway-external");
  const listener = gateway?.spec?.listeners?.find(
    (entry) => entry.name === "https-platform",
  );
  assert.ok(listener?.hostname, "the https-platform listener names a hostname");
  return listener.hostname;
}

test.each(environments)(
  "in %s with the route flag off, the platform-config render is the render without the flag",
  async (environment) => {
    const base = await loadRepository(environment);
    assert.equal(
      render(withFeatures(base, { [routeFlag]: false })),
      render(withoutFlag(base, routeFlag)),
    );
  },
);

test.each(environments)(
  "in %s with the route flag on, the flag service route is on the external Gateway's https-platform listener and has no backend",
  async (environment) => {
    const base = await loadRepository(environment);
    const output = render(withFeatures(base, { [routeFlag]: true }));
    const route = documentNamed(output, "HTTPRoute", "flag-service");
    assert.ok(route, "the flag service route renders");
    assert.equal(route.metadata?.namespace, "kore-system");
    assert.deepEqual(route.spec?.parentRefs, [
      {
        group: "gateway.networking.k8s.io",
        kind: "Gateway",
        name: "kore-gateway-external",
        namespace: "kore-system",
        sectionName: "https-platform",
      },
    ]);
    assert.deepEqual(route.spec?.hostnames, [
      `flags.${externalListenerHostname(output).slice(2)}`,
    ]);
    assert.deepEqual(route.spec?.rules, [
      { matches: [{ path: { type: "PathPrefix", value: "/api" } }] },
    ]);
  },
);

test.each(environments)(
  "in %s with the route flag on, no route in the render sends a call to the flag service",
  async (environment) => {
    const base = await loadRepository(environment);
    const output = render(withFeatures(base, { [routeFlag]: true }));
    const backends = documents(output)
      .filter((document) => document.kind === "HTTPRoute")
      .flatMap((document) => document.spec?.rules ?? [])
      .flatMap((rule) => rule.backendRefs ?? []);
    assert.doesNotMatch(JSON.stringify(backends), /flag-service/);
  },
);

test.each(environments)(
  "in %s with the route flag on, the kore-system namespace carries the shared-Gateway label that the listener selects",
  async (environment) => {
    const base = await loadRepository(environment);
    const output = render(withFeatures(base, { [routeFlag]: true }));
    const namespace = documentNamed(output, "Namespace", "kore-system");
    assert.equal(
      namespace?.metadata?.labels?.["platform.kore.dev/shared-gateway"],
      "true",
    );
  },
);

test("with the route flag on and the https-platform listener off, the chart refuses to render and names external-gateway-static-listener", async () => {
  const base = await loadRepository("nonprod");
  assert.throws(
    () =>
      render(
        withFeatures(base, {
          [routeFlag]: true,
          "external-gateway-static-listener": false,
        }),
      ),
    /external-gateway-static-listener/,
  );
});

test.each(environments)(
  "in %s the route flag is declared for nonprod and prod, requires the flags its route needs, and is off in the overlay",
  async (environment) => {
    const repository = await loadRepository(environment);
    const entry = repository.flags.flags.find(
      (flag) => flag.name === routeFlag,
    );
    assert.ok(entry, `${routeFlag} is declared in the flag catalog`);
    assert.equal(entry.kind, "feature");
    assert.deepEqual(entry.applies, ["nonprod", "prod"]);
    assert.deepEqual(entry.requires, routeRequires);
    assert.equal(repository.environment.features?.[routeFlag], false);
  },
);
