import assert from "node:assert/strict";
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot, flagEntry, loadRepository } from "../../src/config/index.js";
import {
  alertDocument,
  alertFile,
  allRules,
  chartDir,
  chartWithoutAlerts,
  expressionOf,
  render,
  renderWithFlags,
  runPromtool,
  thresholdOf,
  type PlatformAlert,
} from "./platform-alert-rules-support.js";

const failedJobFlag = "failed-job-alerts";
const queryDataFlag = "observability-query-data";
const prerequisiteMessage =
  "failed-job-alerts is on, but observability-query-data is off, so the rule has no data source. Turn observability-query-data on in this environment first, or turn failed-job-alerts off.";
const environmentNames = ["local", "vps", "managed-example", "nonprod", "prod"];
const groupName = "kore.platform.failed-jobs";
const ruleTitle = "KoreJobFailed";
const ruleUid = "kore-platform-job-failed";
const namespaces = ["kore-signin-test", "kore-backup"];
const jobExpression = `kube_job_failed{condition="true",namespace=~"${namespaces.join("|")}"}`;
const jobSummary = "Job {{ $labels.namespace }}/{{ $labels.job_name }} failed";
const commonPrometheus = "infra/environments/common/values/prometheus.yaml";

function jobRule(rules: PlatformAlert[]): PlatformAlert {
  const rule = rules.find((r) => r.title === ruleTitle);
  assert.ok(rule, `${ruleTitle} is rendered`);
  return rule;
}

async function features(
  name: string,
  overrides: Record<string, boolean>,
): Promise<Record<string, boolean>> {
  return { ...(await loadRepository(name)).environment.features, ...overrides };
}

async function renderFeatures(
  values: Record<string, boolean>,
): Promise<string> {
  return render(await chartDir(), JSON.stringify({ features: values }));
}

test("failed-job-alerts applies to local, vps, managed-example, nonprod and prod, with its reason", async () => {
  const { flags } = await loadRepository("nonprod");
  const entry = flagEntry(flags, failedJobFlag);
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, [
    "local",
    "vps",
    "managed-example",
    "nonprod",
    "prod",
  ]);
  assert.equal(
    entry?.reason,
    "The rule raises a notify-only alert when a Job fails in the namespaces in failedJobNamespaces. In vps, nonprod and prod it needs observability-query-data, and the chart refuses it without that flag.",
  );
});

test("every overlay sets failed-job-alerts off and renders no failed-job rule", async () => {
  for (const name of environmentNames) {
    const { environment } = await loadRepository(name);
    assert.equal(environment.features?.[failedJobFlag], false, name);
    const rendered = await renderFeatures(environment.features ?? {});
    assert.equal(
      alertDocument(rendered)
        ? allRules(rendered).some((rule) => rule.title === ruleTitle)
        : false,
      false,
      name,
    );
  }
});

test("with failed-job-alerts off no platform alert file renders the failed-job rule", async () => {
  const rendered = await renderWithFlags({ [failedJobFlag]: false });
  assert.equal(alertDocument(rendered), undefined);
});

test("in vps, nonprod and prod failed-job-alerts on needs observability-query-data on in the same environment", async () => {
  for (const name of ["vps", "nonprod", "prod"]) {
    const off = await features(name, {
      [failedJobFlag]: true,
      [queryDataFlag]: false,
    });
    await assert.rejects(renderFeatures(off), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.ok(error.message.includes(prerequisiteMessage), error.message);
      return true;
    });
    jobRule(allRules(await renderFeatures({ ...off, [queryDataFlag]: true })));
  }
});

test("in local failed-job-alerts on without an observability-query-data key renders the job rule", async () => {
  const on = await features("local", { [failedJobFlag]: true });
  assert.equal(on[queryDataFlag], undefined);
  jobRule(allRules(await renderFeatures(on)));
});

test("with failed-job-alerts off the chart renders byte-identical to the chart without the platform alert template", async () => {
  const chart = await chartDir();
  const without = await chartWithoutAlerts(chart);
  try {
    const off = JSON.stringify({ features: { [failedJobFlag]: false } });
    assert.equal(await render(chart, off), await render(without, off));
    assert.equal(await render(chart), await render(without));
  } finally {
    await rm(without, { recursive: true, force: true });
  }
});

test("with failed-job-alerts on one notify-only rule renders in the Kore folder, in its own group", async () => {
  const file = alertFile(await renderWithFlags({ [failedJobFlag]: true }));
  assert.deepEqual(
    file.groups.map((g) => ({
      orgId: g.orgId,
      name: g.name,
      folder: g.folder,
      interval: g.interval,
    })),
    [{ orgId: 1, name: groupName, folder: "Kore", interval: "1m" }],
  );
  const rule = jobRule(file.groups.flatMap((g) => g.rules));
  assert.equal(rule.uid, ruleUid);
  assert.equal(rule.title, ruleTitle);
  assert.equal(rule.for, "0s");
  assert.deepEqual(rule.labels, {
    severity: "warning",
    enforcement: "notify-only",
  });
});

test("the job rule reads the listed namespaces and alerts when a Job has failed", async () => {
  const rules = allRules(await renderWithFlags({ [failedJobFlag]: true }));
  const rule = jobRule(rules);
  assert.deepEqual(thresholdOf(rule), { type: "gt", params: [0] });
  assert.equal(expressionOf(rule), jobExpression);
  assert.equal(rule.annotations.summary, jobSummary);
});

test("moving failedJobNamespaces moves the namespaces the job rule selects", async () => {
  const rendered = await render(
    await chartDir(),
    JSON.stringify({
      features: { [failedJobFlag]: true },
      failedJobNamespaces: [...namespaces, "kore-extra"],
    }),
  );
  assert.equal(
    expressionOf(jobRule(allRules(rendered))),
    `kube_job_failed{condition="true",namespace=~"${[...namespaces, "kore-extra"].join("|")}"}`,
  );
});

test("the job rule names no contact point, route, receiver or address", async () => {
  const rule = jobRule(
    allRules(await renderWithFlags({ [failedJobFlag]: true })),
  );
  assert.equal(rule.labels.contact_point, undefined);
  assert.equal(rule.labels.receiver, undefined);
  assert.equal(rule.labels.route, undefined);
  assert.doesNotMatch(JSON.stringify(rule), /@|contactPoint|contact_point/);
});

test("with failed-job-alerts on an empty failedJobNamespaces list is refused with a clear message", async () => {
  await assert.rejects(
    render(
      await chartDir(),
      JSON.stringify({
        features: { [failedJobFlag]: true },
        failedJobNamespaces: [],
      }),
    ),
    /failedJobNamespaces is missing or empty[\s\S]*failed-job-alerts/,
  );
});

test("with failed-job-alerts on a missing failedJobNamespaces value is refused with a clear message", async () => {
  await assert.rejects(
    render(
      await chartDir(),
      JSON.stringify({
        features: { [failedJobFlag]: true },
        failedJobNamespaces: null,
      }),
    ),
    /failedJobNamespaces is missing or empty[\s\S]*failed-job-alerts/,
  );
});

test("a failed Job raises KoreJobFailed and names its namespace and Job", async () => {
  const rules = allRules(await renderWithFlags({ [failedJobFlag]: true }));
  await runPromtool(
    rules.filter((r) => r.title === ruleTitle),
    [
      {
        interval: "1m",
        input_series: [
          {
            series:
              'kube_job_failed{condition="true",namespace="kore-backup",job_name="kore-backup-daily"}',
            values: "1x20",
          },
        ],
        alert_rule_test: [
          {
            eval_time: "2m",
            alertname: ruleTitle,
            exp_alerts: [
              {
                exp_labels: {
                  alertname: ruleTitle,
                  severity: "warning",
                  enforcement: "notify-only",
                  condition: "true",
                  namespace: "kore-backup",
                  job_name: "kore-backup-daily",
                },
                exp_annotations: {
                  summary: "Job kore-backup/kore-backup-daily failed",
                },
              },
            ],
          },
        ],
      },
    ],
  );
});

test("a Job that succeeds does not raise KoreJobFailed", async () => {
  const rules = allRules(await renderWithFlags({ [failedJobFlag]: true }));
  await runPromtool(
    rules.filter((r) => r.title === ruleTitle),
    [
      {
        interval: "1m",
        input_series: [
          {
            series:
              'kube_job_failed{condition="false",namespace="kore-backup",job_name="kore-backup-daily"}',
            values: "0x20",
          },
          {
            series:
              'kube_job_succeeded{condition="true",namespace="kore-backup",job_name="kore-backup-daily"}',
            values: "1x20",
          },
        ],
        alert_rule_test: [
          { eval_time: "2m", alertname: ruleTitle, exp_alerts: [] },
        ],
      },
    ],
  );
});

test("a failed Job in a namespace outside the list does not raise KoreJobFailed", async () => {
  const rules = allRules(await renderWithFlags({ [failedJobFlag]: true }));
  await runPromtool(
    rules.filter((r) => r.title === ruleTitle),
    [
      {
        interval: "1m",
        input_series: [
          {
            series:
              'kube_job_failed{condition="true",namespace="default",job_name="other-job"}',
            values: "1x20",
          },
        ],
        alert_rule_test: [
          { eval_time: "2m", alertname: ruleTitle, exp_alerts: [] },
        ],
      },
    ],
  );
});

test("kube-state-metrics excludes only the secrets collector, so the Job collector stays on", async () => {
  const values = parse(
    await readFile(join(await findRoot(), commonPrometheus), "utf8"),
  ) as {
    "kube-state-metrics": { collectorsExclude: string[] };
  };
  assert.deepEqual(values["kube-state-metrics"].collectorsExclude, ["secrets"]);
});
