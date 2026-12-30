import { test } from "vitest";
import {
  renderBackupChart,
  ruleNamed,
  staleTitle,
  unreadableTitle,
} from "./backup-alert-rules-support.js";
import {
  expressionOf,
  runPromtool,
  type PlatformAlert,
} from "./platform-alert-rules-support.js";

const evalAt = "200000s";
const minutes = "3400";
const lastSuccess = (db: string, at: number) => ({
  series: `kore:backup_last_success_timestamp_seconds{database="${db}"}`,
  values: `${at}x${minutes}`,
});
const expected = (db: string) => ({
  series: `kore_backup_expected{database="${db}"}`,
  values: `1x${minutes}`,
});
const scrape = (value: number) => ({
  series: `up{job="kubernetes-pods", pod="kore-backup-watcher-7d9f8c6b5-abcde"}`,
  values: `${value}x${minutes}`,
});

function firing(rule: PlatformAlert, database?: string) {
  const labels =
    database === undefined ? rule.labels : { ...rule.labels, database };
  const summary = rule.annotations.summary ?? "";
  return {
    exp_labels: labels,
    exp_annotations: {
      summary:
        database === undefined
          ? summary
          : summary.replaceAll("{{ $labels.database }}", database),
    },
  };
}

async function check(
  rule: PlatformAlert,
  series: { series: string; values: string }[],
  samples: { labels: string; value: number }[],
  alerts: ReturnType<typeof firing>[],
): Promise<void> {
  await runPromtool(
    [rule],
    [
      {
        interval: "1m",
        input_series: series,
        promql_expr_test: [
          { expr: expressionOf(rule), eval_time: evalAt, exp_samples: samples },
        ],
        alert_rule_test: [
          { eval_time: evalAt, alertname: rule.title, exp_alerts: alerts },
        ],
      },
    ],
  );
}

test("a database whose newest backup is under 1.5 days old has a value, and the backup rule does not fire for it", async () => {
  const rule = ruleNamed(await renderBackupChart(true), staleTitle);
  await check(
    rule,
    [lastSuccess("orders", 196400), expected("orders")],
    [{ labels: '{database="orders"}', value: 3600 }],
    [],
  );
});

test("a database whose newest backup is over 1.5 days old makes the backup rule fire for it", async () => {
  const rule = ruleNamed(await renderBackupChart(true), staleTitle);
  await check(
    rule,
    [lastSuccess("ledger", 50000), expected("ledger")],
    [{ labels: '{database="ledger"}', value: 150000 }],
    [firing(rule, "ledger")],
  );
});

test("a database the watcher has no number for makes the backup rule fire for it", async () => {
  const rule = ruleNamed(await renderBackupChart(true), staleTitle);
  await check(
    rule,
    [expected("payments")],
    [{ labels: '{database="payments"}', value: 1000000000 }],
    [firing(rule, "payments")],
  );
});

test("the unreadable rule fires when the watcher answers 500 on /metrics, and the backup rule stays quiet so no backup is called missing", async () => {
  const unreadable = ruleNamed(await renderBackupChart(true), unreadableTitle);
  const stale = ruleNamed(await renderBackupChart(true), staleTitle);
  await check(
    unreadable,
    [scrape(0)],
    [{ labels: "{}", value: 1 }],
    [firing(unreadable)],
  );
  await check(stale, [scrape(0)], [{ labels: "{}", value: 0 }], []);
});

test("the unreadable rule fires when the watcher pod is missing, so Prometheus has no scrape for it", async () => {
  const rule = ruleNamed(await renderBackupChart(true), unreadableTitle);
  await check(rule, [], [{ labels: "{}", value: 1 }], [firing(rule)]);
});

test("with the watcher pod missing and no backup number for any database, the unreadable rule fires and the stale rule stays quiet", async () => {
  const chart = await renderBackupChart(true);
  const unreadable = ruleNamed(chart, unreadableTitle);
  const stale = ruleNamed(chart, staleTitle);
  await check(
    unreadable,
    [],
    [{ labels: "{}", value: 1 }],
    [firing(unreadable)],
  );
  await check(stale, [], [{ labels: "{}", value: 0 }], []);
});

test("the unreadable rule stays quiet while the watcher answers 200 on /metrics", async () => {
  const rule = ruleNamed(await renderBackupChart(true), unreadableTitle);
  await check(rule, [scrape(1)], [{ labels: "{}", value: 0 }], []);
});
