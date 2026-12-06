import assert from "node:assert/strict";
import {
  chartDir,
  chartWithoutAlerts,
  render,
  renderWithFlags,
  alertDocument,
  alertFile,
  allRules,
  expressionOf,
  runPromtool,
  thresholdOf,
  type PlatformAlert,
} from "./platform-alert-rules-support.js";
import { rm } from "node:fs/promises";
import { test } from "vitest";

const windowVerdictFlag = "window-verdict-alerts";
const groupName = "kore.platform.window-verdict";
const ruleTitle = "KoreWindowVerdictNotice";
const ruleUid = "kore-platform-window-verdict";
const verdictExpression =
  'label_replace(label_replace(time() - kube_configmap_created{namespace="observability",configmap=~"kore-window-verdict-(refuted|inconclusive)-[a-z0-9.-]+-(dark|flag-proof)"}, "verdict", "$1", "configmap", "kore-window-verdict-(refuted|inconclusive)-.*"), "window", "$1", "configmap", ".*-(dark|flag-proof)")';
const verdictSummary =
  "Activation window verdict {{ $labels.verdict }} in the {{ $labels.window }} window; ConfigMap {{ $labels.configmap }} names the app and flag";
const noticeSeconds = 900;

function verdictRule(rules: PlatformAlert[]): PlatformAlert {
  const rule = rules.find((r) => r.title === ruleTitle);
  assert.ok(rule, `${ruleTitle} is rendered`);
  return rule;
}

test("with window-verdict-alerts off no platform alert file renders the verdict rule", async () => {
  const rendered = await renderWithFlags({ [windowVerdictFlag]: false });
  assert.equal(alertDocument(rendered), undefined);
});

test("with window-verdict-alerts off the chart renders byte-identical to the chart without the platform alert template", async () => {
  const chart = await chartDir();
  const without = await chartWithoutAlerts(chart);
  try {
    const off = JSON.stringify({ features: { [windowVerdictFlag]: false } });
    assert.equal(await render(chart, off), await render(without, off));
    assert.equal(await render(chart), await render(without));
  } finally {
    await rm(without, { recursive: true, force: true });
  }
});

test("with window-verdict-alerts on one notify-only rule renders in the Kore folder, in its own group", async () => {
  const file = alertFile(await renderWithFlags({ [windowVerdictFlag]: true }));
  assert.deepEqual(
    file.groups.map((g) => ({
      orgId: g.orgId,
      name: g.name,
      folder: g.folder,
      interval: g.interval,
    })),
    [{ orgId: 1, name: groupName, folder: "Kore", interval: "1m" }],
  );
  const rule = verdictRule(file.groups.flatMap((g) => g.rules));
  assert.equal(rule.uid, ruleUid);
  assert.equal(rule.for, "0s");
  assert.deepEqual(rule.labels, {
    severity: "warning",
    enforcement: "notify-only",
  });
});

test("the verdict rule thresholds the ConfigMap's age at fifteen minutes and names its verdict, window and ConfigMap", async () => {
  const rules = allRules(await renderWithFlags({ [windowVerdictFlag]: true }));
  const rule = verdictRule(rules);
  assert.deepEqual(thresholdOf(rule), { type: "lt", params: [noticeSeconds] });
  assert.equal(expressionOf(rule), verdictExpression);
  assert.equal(rule.annotations.summary, verdictSummary);
});

test("the verdict rule names no contact point, route, receiver or address", async () => {
  const rendered = await renderWithFlags({ [windowVerdictFlag]: true });
  const rule = verdictRule(allRules(rendered));
  assert.equal(rule.labels.contact_point, undefined);
  assert.equal(rule.labels.receiver, undefined);
  assert.equal(rule.labels.route, undefined);
  assert.doesNotMatch(JSON.stringify(rule), /@|contactPoint|contact_point/);
});

test("the verdict rule fires for a refuted or inconclusive verdict younger than fifteen minutes and names it", async () => {
  const rules = allRules(await renderWithFlags({ [windowVerdictFlag]: true }));
  await runPromtool(
    rules.filter((r) => r.title === ruleTitle),
    [
      {
        interval: "1m",
        input_series: [
          {
            series:
              'kube_configmap_created{namespace="observability",configmap="kore-window-verdict-refuted-hello-app-proof-provenance-dark"}',
            values: "1000x20",
          },
          {
            series:
              'kube_configmap_created{namespace="observability",configmap="kore-window-verdict-inconclusive-hello-app-proof-provenance-flag-proof"}',
            values: "1000x20",
          },
        ],
        alert_rule_test: [
          {
            eval_time: "1300s",
            alertname: ruleTitle,
            exp_alerts: [
              {
                exp_labels: {
                  alertname: ruleTitle,
                  severity: "warning",
                  enforcement: "notify-only",
                  namespace: "observability",
                  configmap:
                    "kore-window-verdict-refuted-hello-app-proof-provenance-dark",
                  verdict: "refuted",
                  window: "dark",
                },
                exp_annotations: {
                  summary:
                    "Activation window verdict refuted in the dark window; ConfigMap kore-window-verdict-refuted-hello-app-proof-provenance-dark names the app and flag",
                },
              },
              {
                exp_labels: {
                  alertname: ruleTitle,
                  severity: "warning",
                  enforcement: "notify-only",
                  namespace: "observability",
                  configmap:
                    "kore-window-verdict-inconclusive-hello-app-proof-provenance-flag-proof",
                  verdict: "inconclusive",
                  window: "flag-proof",
                },
                exp_annotations: {
                  summary:
                    "Activation window verdict inconclusive in the flag-proof window; ConfigMap kore-window-verdict-inconclusive-hello-app-proof-provenance-flag-proof names the app and flag",
                },
              },
            ],
          },
        ],
      },
    ],
  );
});

test("the verdict rule fires for each of two windows of one kind, each named by its own window token", async () => {
  const rules = allRules(await renderWithFlags({ [windowVerdictFlag]: true }));
  const first =
    "kore-window-verdict-refuted-hello-app-proof-provenance-20261123t100000000z-dark";
  const second =
    "kore-window-verdict-refuted-hello-app-proof-provenance-20261124t100000000z-dark";
  const exp = (configmap: string) => ({
    exp_labels: {
      alertname: ruleTitle,
      severity: "warning",
      enforcement: "notify-only",
      namespace: "observability",
      configmap,
      verdict: "refuted",
      window: "dark",
    },
    exp_annotations: {
      summary: `Activation window verdict refuted in the dark window; ConfigMap ${configmap} names the app and flag`,
    },
  });
  await runPromtool(
    rules.filter((r) => r.title === ruleTitle),
    [
      {
        interval: "1m",
        input_series: [
          {
            series: `kube_configmap_created{namespace="observability",configmap="${first}"}`,
            values: "1000x20",
          },
          {
            series: `kube_configmap_created{namespace="observability",configmap="${second}"}`,
            values: "1000x20",
          },
        ],
        alert_rule_test: [
          {
            eval_time: "1300s",
            alertname: ruleTitle,
            exp_alerts: [exp(first), exp(second)],
          },
        ],
      },
    ],
  );
});

test("the verdict rule does not fire for a verdict ConfigMap older than fifteen minutes", async () => {
  const rules = allRules(await renderWithFlags({ [windowVerdictFlag]: true }));
  await runPromtool(
    rules.filter((r) => r.title === ruleTitle),
    [
      {
        interval: "1m",
        input_series: [
          {
            series:
              'kube_configmap_created{namespace="observability",configmap="kore-window-verdict-refuted-hello-app-proof-provenance-dark"}',
            values: "0x20",
          },
        ],
        alert_rule_test: [
          { eval_time: "1300s", alertname: ruleTitle, exp_alerts: [] },
        ],
      },
    ],
  );
});

test("the verdict rule does not fire for a confirmed verdict or a ConfigMap of another name", async () => {
  const rules = allRules(await renderWithFlags({ [windowVerdictFlag]: true }));
  await runPromtool(
    rules.filter((r) => r.title === ruleTitle),
    [
      {
        interval: "1m",
        input_series: [
          {
            series:
              'kube_configmap_created{namespace="observability",configmap="kore-window-verdict-confirmed-hello-app-proof-provenance-dark"}',
            values: "1000x20",
          },
          {
            series:
              'kube_configmap_created{namespace="observability",configmap="kore-window-verdict-refuted-hello-app-proof-provenance-other"}',
            values: "1000x20",
          },
          {
            series:
              'kube_configmap_created{namespace="kube-system",configmap="kore-window-verdict-refuted-hello-app-proof-provenance-dark"}',
            values: "1000x20",
          },
        ],
        alert_rule_test: [
          { eval_time: "1300s", alertname: ruleTitle, exp_alerts: [] },
        ],
      },
    ],
  );
});
