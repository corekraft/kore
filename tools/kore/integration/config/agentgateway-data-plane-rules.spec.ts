import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  componentValues,
  findRoot,
  flagEntry,
  loadRepository,
  requiredFlags,
} from "../../src/config/index.js";

const run = promisify(execFile);

type Json = Record<string, any>;

const dataPlane = "agentgateway-data-plane-metrics";
const podRules = "agentgateway-pod-scrape-rules";
const podRulesOn = [`features.${dataPlane}=true`, `features.${podRules}=true`];
const podRulesOff = [
  `features.${dataPlane}=true`,
  `features.${podRules}=false`,
];
const ruleKey = "agentgateway-data-plane.yaml";
const ruleDir = "/etc/kore/rules";
const ruleMount = `${ruleDir}/${ruleKey}`;
const podJob = /(^|[{,\s])job="kubernetes-pods"(,|\}|$)/;
const reloadLayer = (environment: string) =>
  `infra/environments/${environment}/values/prometheus-data-plane-reload.yaml`;

const isMap = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function merge(base: Json, layer: Json): Json {
  const out: Json = { ...base };
  for (const [key, value] of Object.entries(layer)) {
    const prior = out[key];
    out[key] = isMap(prior) && isMap(value) ? merge(prior, value) : value;
  }
  return out;
}

async function renderedPrometheus(
  environment: string,
  features: Record<string, boolean> = {},
): Promise<Json> {
  const base = await loadRepository(environment);
  const repository = {
    ...base,
    environment: {
      ...base.environment,
      features: { ...base.environment.features, ...features },
    },
  };
  const component = repository.catalog.components.find(
    (candidate) => candidate.name === "prometheus",
  );
  assert.ok(component, "prometheus is a catalog component");
  let rendered: Json = {};
  for (const path of componentValues(repository, component)) {
    const layer = JSON.parse(
      await readFile(join(repository.root, path), "utf8"),
    );
    rendered = merge(rendered, layer);
  }
  return rendered;
}

const ruleMountEntry = {
  name: "kore-prometheus-rules",
  mountPath: ruleDir,
  configMap: "kore-prometheus-rules",
  readOnly: true,
};

async function renderChart(...sets: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "kore-test",
    join(root, "infra/observability/config"),
    "--namespace",
    "observability",
    ...sets.flatMap((set) => ["--set-json", set]),
  ]);
  return stdout;
}

function ruleFile(rendered: string, key = ruleKey): string {
  const lines = rendered
    .slice(rendered.indexOf("name: kore-prometheus-rules"))
    .split("\n");
  const block = lines.indexOf(`  ${key}: |`);
  if (block !== -1) {
    const body: string[] = [];
    for (const line of lines.slice(block + 1)) {
      if (line !== "" && !line.startsWith("    ")) {
        break;
      }
      body.push(line.slice(4));
    }
    return body.join("\n");
  }
  const prefix = `  ${key}: `;
  const inline = lines.find((line) => line.startsWith(prefix));
  assert.ok(inline, `kore-prometheus-rules carries ${key}`);
  return JSON.parse(inline.slice(prefix.length));
}

function expressions(rules: string): string[] {
  return [...rules.matchAll(/^\s*expr: (.*)$/gm)].map((match) => match[1]!);
}

function unfilteredSeries(exprs: string[]): string[] {
  return exprs.flatMap((expr) =>
    [...expr.matchAll(/agentgateway_[a-z_]+(\{[^}]*\})?/g)]
      .filter((match) => !podJob.test(match[1] ?? ""))
      .map((match) => match[0]),
  );
}

async function promtoolCheck(rules: string): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "kore-agentgateway-rules-"));
  try {
    const path = join(dir, ruleKey);
    await writeFile(path, rules);
    await run("promtool", ["check", "rules", path]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("with agentgateway-pod-scrape-rules on, the rule file records the request rate, the 5xx error ratio and the p95 latency per route", async () => {
  const rules = ruleFile(await renderChart(...podRulesOn));
  const records = [...rules.matchAll(/^\s*- record: (\S+)$/gm)].map(
    (match) => match[1],
  );
  assert.deepEqual(records, [
    "kore:route_requests_rate5m",
    "kore:route_error_ratio_5m",
    "kore:route_latency_p95_5m",
  ]);
  const exprs = expressions(rules);
  assert.equal(exprs.length, 3);
  for (const expr of exprs) {
    assert.match(expr, /\broute\b/, "each rule keeps the route key");
  }
});

test('every agentgateway series a rule reads is selected with job="kubernetes-pods", and no rule drops the filter', async () => {
  const exprs = expressions(ruleFile(await renderChart(...podRulesOn)));
  const series = exprs.flatMap((expr) => [
    ...expr.matchAll(/agentgateway_[a-z_]+/g),
  ]);
  assert.ok(series.length >= 3, "the rules read the agentgateway series");
  assert.deepEqual(unfilteredSeries(exprs), []);
});

test("the job check flags a series read without the pod filter, or with the service-endpoints job, so a dropped filter fails the rendered-output test", () => {
  const exprs = [
    "sum by (route) (rate(agentgateway_requests_total[5m]))",
    'sum by (route) (rate(agentgateway_requests_total{job="kubernetes-service-endpoints"}[5m]))',
    'sum by (route) (rate(agentgateway_requests_total{job="kubernetes-pods"}[5m]))',
  ];
  assert.deepEqual(unfilteredSeries(exprs), [
    "agentgateway_requests_total",
    'agentgateway_requests_total{job="kubernetes-service-endpoints"}',
  ]);
});

test("with agentgateway-data-plane-metrics on and agentgateway-pod-scrape-rules off, no agentgateway rule renders, and the platform rule files still do", async () => {
  const rendered = await renderChart(...podRulesOff);
  const rules = ruleFile(rendered);
  assert.doesNotMatch(rules, /record:/);
  assert.doesNotMatch(rules, /agentgateway_/);
  assert.doesNotMatch(rules, /kore:route_/);
  assert.match(rendered, /^ {2}services\.yaml: /m);
});

test("the rendered rule file passes promtool check rules, with agentgateway-pod-scrape-rules on and off", async () => {
  await promtoolCheck(ruleFile(await renderChart(...podRulesOn)));
  await promtoolCheck(ruleFile(await renderChart(...podRulesOff)));
});

test.each([
  "infra/environments/local/values/prometheus.yaml",
  "infra/environments/vps/values/prometheus.yaml",
  "infra/environments/vps/values/prometheus-disk-alerts.yaml",
])(
  "%s lists the agentgateway rule file in rule_files, so Prometheus loads it from the kore-prometheus-rules mount",
  async (path) => {
    const values = JSON.parse(
      await readFile(join(await findRoot(), path), "utf8"),
    );
    assert.ok(
      values.serverFiles["prometheus.yml"].rule_files.includes(ruleMount),
    );
  },
);

const reloaderOf = (rendered: Json): Json =>
  rendered.configmapReload?.prometheus ?? {};

test.each(["local", "vps"])(
  "with agentgateway-pod-scrape-rules on, the %s config reloader mounts kore-prometheus-rules and watches /etc/kore/rules, so a flag flip reloads the rule files",
  async (environment) => {
    const rendered = await renderedPrometheus(environment, {
      [dataPlane]: true,
      [podRules]: true,
    });
    assert.deepEqual(
      reloaderOf(rendered).extraConfigmapMounts,
      [ruleMountEntry],
      "the reloader sidecar mounts the rules ConfigMap",
    );
    assert.ok(
      reloaderOf(rendered).extraVolumeDirs.includes(ruleDir),
      "the reloader sidecar watches the rules directory",
    );
  },
);

test.each(["local", "vps"])(
  "with agentgateway-data-plane-metrics on and agentgateway-pod-scrape-rules off, the %s config reloader has no rules mount and watches no rules directory, so the pod spec is unchanged",
  async (environment) => {
    const rendered = await renderedPrometheus(environment, {
      [dataPlane]: true,
      [podRules]: false,
    });
    assert.equal(reloaderOf(rendered).extraConfigmapMounts, undefined);
    assert.equal(reloaderOf(rendered).extraVolumeDirs, undefined);
  },
);

test.each(["local", "vps"])(
  "the %s reloader mount is a values layer that only agentgateway-pod-scrape-rules applies, through valuesFlags",
  async (environment) => {
    const repository = await loadRepository(environment);
    const prometheus = repository.catalog.components.find(
      ({ name }) => name === "prometheus",
    );
    assert.ok(prometheus, "prometheus is a catalog component");
    assert.equal(prometheus.valuesFlags?.[reloadLayer(environment)], podRules);

    const withFlag = (on: boolean) => ({
      ...repository,
      environment: {
        ...repository.environment,
        features: { [podRules]: on },
      },
    });
    assert.equal(
      componentValues(withFlag(false), prometheus).includes(
        reloadLayer(environment),
      ),
      false,
    );
    assert.equal(
      componentValues(withFlag(true), prometheus).includes(
        reloadLayer(environment),
      ),
      true,
    );
  },
);

test("with prometheus-disk-alerts on and agentgateway-pod-scrape-rules on, the vps config reloader keeps the rules mount and watch beside the disk rules mount, because the disk layer sets the reloader's lists in full", async () => {
  const rendered = await renderedPrometheus("vps", {
    "prometheus-disk-alerts": true,
    [dataPlane]: true,
    [podRules]: true,
  });
  assert.deepEqual(reloaderOf(rendered).extraConfigmapMounts, [
    ruleMountEntry,
    {
      name: "kore-prometheus-disk-rules",
      mountPath: "/etc/kore/disk-rules",
      configMap: "kore-prometheus-disk-rules",
      readOnly: true,
    },
  ]);
  assert.deepEqual(reloaderOf(rendered).extraVolumeDirs, [
    ruleDir,
    "/etc/kore/disk-rules",
  ]);
});

test.each(["local", "vps", "managed-example"])(
  "the %s overlay declares agentgateway-pod-scrape-rules false, so merging renders no pod-scrape rule and no reloader mount there",
  async (environment) => {
    const repository = await loadRepository(environment);
    assert.equal(repository.environment.features?.[podRules], false);
  },
);

test("agentgateway-pod-scrape-rules is a feature flag for local, vps and managed-example that requires agentgateway-data-plane-metrics, so it turns on only after the metrics flag", async () => {
  const { flags } = await loadRepository("local");
  assert.equal(flagEntry(flags, podRules)?.kind, "feature");
  assert.deepEqual(flagEntry(flags, podRules)?.applies, [
    "local",
    "vps",
    "managed-example",
  ]);
  assert.deepEqual(requiredFlags(flags, podRules), [dataPlane]);
});
