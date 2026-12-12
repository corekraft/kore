import assert from "node:assert/strict";
import { test } from "node:test";
import {
  alertFileOf,
  prometheusRules,
  renderServiceAlerts,
} from "./render-service-alert-rules.mjs";

const query = {
  refId: "A",
  model: { refId: "A", expr: "kore:namespace_restarts_increase15m" },
};
const threshold = (type, params) => ({
  refId: "C",
  model: { refId: "C", conditions: [{ evaluator: { type, params } }] },
});
const rule = (data = [query, threshold("gt", [3])]) => ({
  uid: "kore-0123",
  title: "ServiceRestartLoop",
  condition: "C",
  data,
  noDataState: "OK",
  execErrState: "Error",
  for: "5m",
  labels: { severity: "warning", service: "shop", enforcement: "notify-only" },
  annotations: { summary: "Containers of service shop restarted" },
});
const fileOf = (...rules) => ({
  apiVersion: 1,
  groups: [{ orgId: 1, name: "kore.service.shop", rules }],
});
const rulesConfigMap = (servicesFile) =>
  [
    "kind: ConfigMap",
    "metadata:",
    "  name: kore-service-rules",
    "data:",
    "  services.yaml: |",
    `    ${servicesFile}`,
    "",
  ].join("\n");
const emptyFile = '{"apiVersion":1,"groups":[]}';

test("a rule that fires above its limit becomes an alert that compares its query above that limit, keeping its name, duration, labels and summary", () => {
  assert.deepEqual(prometheusRules(fileOf(rule())), {
    groups: [
      {
        name: "kore.service.shop",
        rules: [
          {
            alert: "ServiceRestartLoop",
            expr: "(kore:namespace_restarts_increase15m) > 3",
            for: "5m",
            labels: rule().labels,
            annotations: rule().annotations,
          },
        ],
      },
    ],
  });
});

test("a rule that fires below its limit becomes an alert that compares its query below that limit", () => {
  const [alert] = prometheusRules(fileOf(rule([query, threshold("lt", [1])])))
    .groups[0].rules;
  assert.equal(alert.expr, "(kore:namespace_restarts_increase15m) < 1");
});

test("a threshold type with no PromQL operator is refused, and the error names the type and the file to change", () => {
  assert.throws(
    () => prometheusRules(fileOf(rule([query, threshold("within", [1])]))),
    /`within`, which has no PromQL operator.*render-service-alert-rules\.mjs/,
  );
});

test("a rule with no threshold condition is refused, and the error names the rule", () => {
  assert.throws(
    () => prometheusRules(fileOf(rule([query]))),
    /ServiceRestartLoop has no query and threshold/,
  );
});

test("the rules ConfigMap's services file is read out of the chart's rendered output", () => {
  assert.deepEqual(alertFileOf(rulesConfigMap(emptyFile)), {
    apiVersion: 1,
    groups: [],
  });
});

test("a chart output with no rules ConfigMap is refused, and the error names the chart", () => {
  assert.throws(
    () => alertFileOf("kind: ConfigMap\nmetadata:\n  name: other\n"),
    /no kore-service-rules ConfigMap.*infra\/charts\/service-observability/,
  );
});

test("rendering runs helm template on the chart with each service set, and runs no other command", async () => {
  const calls = [];
  const run = async (file, args) => {
    calls.push({ file, args });
    return { stdout: rulesConfigMap(emptyFile) };
  };
  const file = await renderServiceAlerts({
    run,
    chart: "infra/charts/service-observability",
    services: ["shop"],
  });
  assert.deepEqual(file, { apiVersion: 1, groups: [] });
  assert.deepEqual(calls, [
    {
      file: "helm",
      args: [
        "template",
        "kore-service-observability",
        "infra/charts/service-observability",
        "--namespace",
        "observability",
        "--set-json",
        'services=["shop"]',
      ],
    },
  ]);
});
