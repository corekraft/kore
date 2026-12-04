import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import {
  alertDocument,
  alertFile,
  allRules,
  chartDir,
  collectorFlag,
  diskFlag,
  expressionOf,
  render,
  renderWithFlags,
  ruleTitles,
  runPromtool,
  thresholdOf,
  type PlatformAlert,
} from "./platform-alert-rules-support.js";

interface Expected {
  title: string;
  uid: string;
  group: string;
  flag: string;
  severity: string;
  for: string;
  expr: string;
  type: "gt";
  threshold: number;
  summary: string;
}

const collectorRules: Expected[] = [
  {
    title: "KoreCollectorDown",
    uid: "kore-platform-collector-down",
    group: "kore.platform.collector",
    flag: collectorFlag,
    severity: "critical",
    for: "5m",
    expr: 'absent(up{job="otel-collector-self"} == 1)',
    type: "gt",
    threshold: 0,
    summary: "OpenTelemetry Collector is not being scraped or is down",
  },
  {
    title: "KoreCollectorQueueNearCapacity",
    uid: "kore-platform-collector-queue-full",
    group: "kore.platform.collector",
    flag: collectorFlag,
    severity: "warning",
    for: "10m",
    expr: "max by (exporter) (otelcol_exporter_queue_size / otelcol_exporter_queue_capacity)",
    type: "gt",
    threshold: 0.8,
    summary:
      "OpenTelemetry Collector exporter queue is above 80 percent of capacity",
  },
  {
    title: "KoreCollectorDroppedData",
    uid: "kore-platform-collector-dropped",
    group: "kore.platform.collector",
    flag: collectorFlag,
    severity: "warning",
    for: "10m",
    expr: "sum(rate(otelcol_processor_dropped_spans_total[5m]) or rate(otelcol_processor_dropped_metric_points_total[5m]) or rate(otelcol_processor_dropped_log_records_total[5m]))",
    type: "gt",
    threshold: 0,
    summary: "OpenTelemetry Collector is dropping telemetry",
  },
  {
    title: "KoreCollectorRefusingData",
    uid: "kore-platform-collector-refusing",
    group: "kore.platform.collector",
    flag: collectorFlag,
    severity: "warning",
    for: "10m",
    expr: "sum(rate(otelcol_processor_refused_spans_total[5m]) or rate(otelcol_processor_refused_metric_points_total[5m]) or rate(otelcol_processor_refused_log_records_total[5m]))",
    type: "gt",
    threshold: 0,
    summary:
      "OpenTelemetry Collector is refusing telemetry because memory is limited",
  },
  {
    title: "KoreCollectorExporterFailure",
    uid: "kore-platform-collector-export-failure",
    group: "kore.platform.collector",
    flag: collectorFlag,
    severity: "critical",
    for: "5m",
    expr: "sum(rate(otelcol_exporter_send_failed_spans_total[5m]) or rate(otelcol_exporter_send_failed_metric_points_total[5m]) or rate(otelcol_exporter_send_failed_log_records_total[5m]))",
    type: "gt",
    threshold: 0,
    summary: "OpenTelemetry Collector exporter is failing",
  },
];

const diskRules: Expected[] = [
  {
    title: "KoreVolumeFillHigh",
    uid: "kore-platform-disk-volume-fill",
    group: "kore.platform.disk",
    flag: diskFlag,
    severity: "warning",
    for: "10m",
    expr: "kore:volume_fill_ratio",
    type: "gt",
    threshold: 0.85,
    summary: "A volume on the node is more than 85 percent full",
  },
  {
    title: "KoreNodeFilesystemCritical",
    uid: "kore-platform-disk-node-fs-critical",
    group: "kore.platform.disk",
    flag: diskFlag,
    severity: "critical",
    for: "5m",
    expr: "1 - kore:node_filesystem_free_ratio",
    type: "gt",
    threshold: 0.9,
    summary:
      "The node filesystem that holds the volumes is more than 90 percent full",
  },
];

const sevenRules = [...collectorRules, ...diskRules];

const bothOn = { [collectorFlag]: true, [diskFlag]: true };

function assertRuleMatches(rule: PlatformAlert, expected: Expected): void {
  assert.equal(rule.uid, expected.uid, expected.title);
  assert.equal(rule.title, expected.title, expected.title);
  assert.equal(rule.for, expected.for, expected.title);
  assert.equal(rule.condition, "C", expected.title);
  assert.equal(expressionOf(rule), expected.expr, expected.title);
  assert.deepEqual(
    thresholdOf(rule),
    { type: expected.type, params: [expected.threshold] },
    expected.title,
  );
  assert.equal(rule.labels.severity, expected.severity, expected.title);
  assert.equal(rule.labels.enforcement, "notify-only", expected.title);
  assert.deepEqual(rule.annotations, { summary: expected.summary });
}

test("with both new flags off the chart renders byte-identical with and without the two alert templates", async () => {
  const chart = await chartDir();
  const without = await mkdtemp(join(tmpdir(), "kore-observability-config-"));
  try {
    await cp(chart, without, { recursive: true });
    await rm(join(without, "templates/platform-alert-rules.yaml"));
    await rm(join(without, "templates/prometheus-disk-rules.yaml"));
    const off = JSON.stringify({
      features: { [collectorFlag]: false, [diskFlag]: false },
    });
    assert.equal(await render(chart, off), await render(without, off));
    assert.equal(await render(chart), await render(without));
  } finally {
    await rm(without, { recursive: true, force: true });
  }
});

test("with collector-health-alerts off no platform alert file renders the collector rules", async () => {
  const rendered = await renderWithFlags({ [collectorFlag]: false });
  assert.equal(alertDocument(rendered), undefined);
});

test("with collector-health-alerts on the five collector rules render as Grafana-managed rules in one group in the Kore folder", async () => {
  const rendered = await renderWithFlags({ [collectorFlag]: true });
  const file = alertFile(rendered);
  assert.deepEqual(
    file.groups.map((g) => ({
      orgId: g.orgId,
      name: g.name,
      folder: g.folder,
      interval: g.interval,
    })),
    [
      {
        orgId: 1,
        name: "kore.platform.collector",
        folder: "Kore",
        interval: "1m",
      },
    ],
  );
  assert.deepEqual(
    ruleTitles(rendered),
    collectorRules.map((rule) => rule.title),
  );
});

test("each collector rule keeps its expression, threshold, window, severity and summary", async () => {
  const rules = allRules(await renderWithFlags({ [collectorFlag]: true }));
  assert.equal(rules.length, collectorRules.length);
  for (const expected of collectorRules) {
    const rule = rules.find((r) => r.title === expected.title);
    assert.ok(rule, `${expected.title} is rendered`);
    assertRuleMatches(rule, expected);
  }
});

test("with prometheus-disk-alerts off no platform alert file renders the disk rules", async () => {
  const rendered = await renderWithFlags({ [diskFlag]: false });
  assert.equal(alertDocument(rendered), undefined);
});

test("with prometheus-disk-alerts on the two disk rules render as Grafana-managed rules in the Kore folder, with the thresholds as values", async () => {
  const rendered = await renderWithFlags({ [diskFlag]: true });
  const file = alertFile(rendered);
  assert.deepEqual(
    file.groups.map((g) => ({
      orgId: g.orgId,
      name: g.name,
      folder: g.folder,
      interval: g.interval,
    })),
    [{ orgId: 1, name: "kore.platform.disk", folder: "Kore", interval: "1m" }],
  );
  const rules = allRules(rendered);
  assert.deepEqual(
    rules.map((rule) => rule.title),
    diskRules.map((rule) => rule.title),
  );
  for (const expected of diskRules) {
    const rule = rules.find((r) => r.title === expected.title);
    assert.ok(rule, `${expected.title} is rendered`);
    assertRuleMatches(rule, expected);
  }
});

test("moving a disk threshold value moves its Grafana threshold and summary, never a literal", async () => {
  const rendered = await render(
    await chartDir(),
    JSON.stringify({ features: { [diskFlag]: true } }),
    "disk.volumeFillPercent=70",
    "disk.nodeFilesystemCriticalPercent=80",
  );
  const rules = allRules(rendered);
  const fill = rules.find((r) => r.title === "KoreVolumeFillHigh");
  const node = rules.find((r) => r.title === "KoreNodeFilesystemCritical");
  assert.ok(fill && node);
  assert.deepEqual(thresholdOf(fill), { type: "gt", params: [0.7] });
  assert.deepEqual(thresholdOf(node), { type: "gt", params: [0.8] });
  assert.equal(
    fill.annotations["summary"],
    "A volume on the node is more than 70 percent full",
  );
  assert.equal(
    node.annotations["summary"],
    "The node filesystem that holds the volumes is more than 80 percent full",
  );
});

test("with both new flags on all seven rules render, and none is dropped", async () => {
  const titles = ruleTitles(await renderWithFlags(bothOn));
  assert.deepEqual([...titles].sort(), sevenRules.map((r) => r.title).sort());
});

test("with both new flags on every one of the seven rules is notify-only and carries no destination label", async () => {
  const rules = allRules(await renderWithFlags(bothOn));
  for (const rule of rules) {
    assert.deepEqual(
      Object.keys(rule.labels).sort(),
      ["enforcement", "severity"],
      `${rule.title} carries no contact point or other destination label`,
    );
    assert.equal(rule.labels.enforcement, "notify-only", rule.title);
    assert.equal(rule.noDataState, "OK", rule.title);
    assert.equal(rule.execErrState, "Error", rule.title);
    const query = rule.data.find((d) => d.refId === "A");
    assert.equal(query?.datasourceUid, "prometheus", rule.title);
  }
});

test("every moved rule uid is unique and within Grafana's 40-character limit", async () => {
  const uids = allRules(await renderWithFlags(bothOn)).map((r) => r.uid);
  assert.equal(new Set(uids).size, uids.length);
  for (const uid of uids) {
    assert.ok(uid.length <= 40, `${uid} is at most 40 characters`);
  }
});

test("the seven moved rules are valid Prometheus expressions once their thresholds are written back", async () => {
  await runPromtool(allRules(await renderWithFlags(bothOn)), []);
});
