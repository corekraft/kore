import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);

const flagOn = "features.agentgateway-data-plane-metrics=true";
const flagOff = "features.agentgateway-data-plane-metrics=false";
const ruleKey = "agentgateway-data-plane.yaml";
const ruleMount = `/etc/kore/rules/${ruleKey}`;
const podJob = /(^|[{,\s])job="kubernetes-pods"(,|\}|$)/;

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

test("with agentgateway-data-plane-metrics on, the rule file records the request rate, the 5xx error ratio and the p95 latency per route", async () => {
  const rules = ruleFile(await renderChart(flagOn));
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
  const exprs = expressions(ruleFile(await renderChart(flagOn)));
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

test("with agentgateway-data-plane-metrics off, no agentgateway rule renders, and the platform rule files still do", async () => {
  const rendered = await renderChart(flagOff);
  const rules = ruleFile(rendered);
  assert.doesNotMatch(rules, /record:/);
  assert.doesNotMatch(rules, /agentgateway_/);
  assert.doesNotMatch(rules, /kore:route_/);
  assert.match(rendered, /^ {2}services\.yaml: /m);
});

test("the rendered rule file passes promtool check rules, with the flag on and with it off", async () => {
  await promtoolCheck(ruleFile(await renderChart(flagOn)));
  await promtoolCheck(ruleFile(await renderChart(flagOff)));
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
