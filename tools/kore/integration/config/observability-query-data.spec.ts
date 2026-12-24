import assert from "node:assert/strict";
import { test } from "vitest";
import {
  alertExpressions,
  dashboardExpressions,
  dataSourceUids,
  declaredDataSources,
  loadedRules,
  namespacesIn,
  observabilityOf,
  providerPaths,
  recordedNames,
  scrapeJobs,
} from "./observability-query-data-support.js";

const environments = ["local", "vps", "nonprod", "prod"];

const missing = (used: Iterable<string>, given: Iterable<string>): string[] => {
  const known = new Set(given);
  return [...new Set(used)].filter((name) => !known.has(name)).sort();
};

const matches = (texts: readonly string[], pattern: RegExp): string[] =>
  texts.flatMap((text) => [...text.matchAll(pattern)].map((hit) => hit[1]!));

for (const name of environments) {
  test(`in ${name}, Grafana declares each data source that an alert rule or a dashboard names`, async () => {
    const observability = await observabilityOf(name);
    const used = dataSourceUids(observability);
    assert.ok(used.includes("prometheus"), "the rules name a data source");
    assert.deepEqual(missing(used, declaredDataSources(observability)), []);
  });

  test(`in ${name}, Grafana mounts the platform dashboards and has a provider that reads their folder`, async () => {
    const { grafana } = await observabilityOf(name);
    assert.equal(
      grafana.dashboardsConfigMaps?.["kore"],
      "kore-grafana-dashboards",
    );
    assert.deepEqual(providerPaths(grafana), [
      "/var/lib/grafana/dashboards/kore",
    ]);
  });

  test(`in ${name}, Prometheus loads a rule file that records each kore: metric that an alert or a dashboard queries`, async () => {
    const observability = await observabilityOf(name);
    const used = matches(
      [
        ...alertExpressions(observability),
        ...dashboardExpressions(observability),
      ],
      /\b(kore:[a-zA-Z0-9_:]+)/g,
    );
    assert.ok(used.includes("kore:namespace_available_replicas"));
    assert.deepEqual(missing(used, recordedNames(observability)), []);
  });

  test(`in ${name}, Prometheus scrapes each job that a loaded rule names, and the metrics port of the collector`, async () => {
    const observability = await observabilityOf(name);
    const named = matches(
      loadedRules(observability).map(({ expr }) => expr),
      /\bup\{job="([^"]+)"/g,
    );
    const jobs = scrapeJobs(observability);
    assert.deepEqual(missing(named, jobs.keys()), []);
    assert.deepEqual(
      missing(
        [
          "otel-collector.observability.svc:8888",
          "otel-collector.observability.svc:8889",
        ],
        [...jobs.values()].flat(),
      ),
      [],
    );
  });

  test(`in ${name}, each service alert and dashboard queries the namespace of the service in ${name}, not in another environment`, async () => {
    const observability = await observabilityOf(name);
    const namespaces = namespacesIn([
      ...alertExpressions(observability),
      ...dashboardExpressions(observability),
    ]);
    assert.ok(namespaces.length > 0, "a service has an alert");
    assert.deepEqual(
      namespaces.filter((namespace) => !namespace.endsWith(`--${name}`)),
      [],
    );
  });
}
