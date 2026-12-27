import assert from "node:assert/strict";
import { test } from "vitest";
import {
  allRules,
  expiryRuleTitle,
  listenerSetsFlag,
  renderWithBothFlags,
  renderWithFlags,
  runPromtool,
} from "./platform-alert-rules-support.js";

const ruleByTitle = async (title: string) => {
  const rule = allRules(await renderWithBothFlags()).find(
    (r) => r.title === title,
  );
  assert.ok(rule, `${title} is rendered`);
  return rule;
};

const expiryRule = async () => {
  const rule = allRules(
    await renderWithFlags({ [listenerSetsFlag]: true }),
  ).find((r) => r.title === expiryRuleTitle);
  assert.ok(rule, `${expiryRuleTitle} is rendered`);
  return rule;
};

test("the sync-error rule fires when external-dns keeps reporting errors past fifteen minutes, and stays quiet on a healthy series", async () => {
  const sync = await ruleByTitle("ExternalDNSSyncErrors");
  const errors = "external_dns_controller_consecutive_soft_errors";
  await runPromtool(
    [sync],
    [
      {
        interval: "1m",
        name: "sync errors persist past fifteen minutes and fire",
        input_series: [{ series: errors, values: "0+0x5 3+0x20" }],
        alert_rule_test: [
          {
            eval_time: "20m",
            alertname: "ExternalDNSSyncErrors",
            exp_alerts: [],
          },
          {
            eval_time: "26m",
            alertname: "ExternalDNSSyncErrors",
            exp_alerts: [
              {
                exp_labels: { severity: "warning", enforcement: "notify-only" },
                exp_annotations: sync.annotations,
              },
            ],
          },
        ],
      },
      {
        interval: "1m",
        name: "a healthy external-dns stays quiet",
        input_series: [{ series: errors, values: "0+0x30" }],
        alert_rule_test: [
          {
            eval_time: "26m",
            alertname: "ExternalDNSSyncErrors",
            exp_alerts: [],
          },
        ],
      },
    ],
  );
});

test("the not-Ready rule fires when a certificate stays not Ready past fifteen minutes, and stays quiet when it is Ready", async () => {
  const notReady = await ruleByTitle("CertificateNotReady");
  const ready =
    'certmanager_certificate_ready_status{name="shop-tls",namespace="platform",condition="True"}';
  await runPromtool(
    [notReady],
    [
      {
        interval: "1m",
        name: "a certificate that is not Ready fires after fifteen minutes",
        input_series: [{ series: ready, values: "0+0x40" }],
        alert_rule_test: [
          {
            eval_time: "10m",
            alertname: "CertificateNotReady",
            exp_alerts: [],
          },
          {
            eval_time: "20m",
            alertname: "CertificateNotReady",
            exp_alerts: [
              {
                exp_labels: {
                  name: "shop-tls",
                  namespace: "platform",
                  condition: "True",
                  severity: "critical",
                  enforcement: "notify-only",
                },
                exp_annotations: notReady.annotations,
              },
            ],
          },
        ],
      },
      {
        interval: "1m",
        name: "a Ready certificate stays quiet",
        input_series: [{ series: ready, values: "1+0x40" }],
        alert_rule_test: [
          {
            eval_time: "20m",
            alertname: "CertificateNotReady",
            exp_alerts: [],
          },
        ],
      },
    ],
  );
});

test("the near-expiry rule fires for a certificate under fourteen days left, and stays quiet with thirty days left", async () => {
  const expiry = await ruleByTitle("CertificateNearExpiry");
  const notAfter =
    'certmanager_certificate_expiration_timestamp_seconds{name="shop-tls",namespace="platform"}';
  await runPromtool(
    [expiry],
    [
      {
        interval: "1m",
        name: "a certificate under fourteen days left fires after an hour",
        input_series: [{ series: notAfter, values: "1209599+0x130" }],
        alert_rule_test: [
          {
            eval_time: "30m",
            alertname: "CertificateNearExpiry",
            exp_alerts: [],
          },
          {
            eval_time: "70m",
            alertname: "CertificateNearExpiry",
            exp_alerts: [
              {
                exp_labels: {
                  name: "shop-tls",
                  namespace: "platform",
                  severity: "warning",
                  enforcement: "notify-only",
                },
                exp_annotations: expiry.annotations,
              },
            ],
          },
        ],
      },
      {
        interval: "1m",
        name: "a certificate with thirty days left stays quiet",
        input_series: [{ series: notAfter, values: "3801600+0x130" }],
        alert_rule_test: [
          {
            eval_time: "70m",
            alertname: "CertificateNearExpiry",
            exp_alerts: [],
          },
        ],
      },
    ],
  );
});

test("the 21-day expiry rule fires at twenty-one days or less left, and stays quiet with twenty-two days left", async () => {
  const rule = await expiryRule();
  const notAfter =
    'certmanager_certificate_expiration_timestamp_seconds{name="shop-tls",namespace="platform"}';
  await runPromtool(
    [rule],
    [
      {
        interval: "1m",
        name: "a certificate with exactly twenty-one days left fires after an hour",
        input_series: [{ series: notAfter, values: "1814400+0x130" }],
        alert_rule_test: [
          {
            eval_time: "30m",
            alertname: expiryRuleTitle,
            exp_alerts: [],
          },
          {
            eval_time: "70m",
            alertname: expiryRuleTitle,
            exp_alerts: [
              {
                exp_labels: {
                  name: "shop-tls",
                  namespace: "platform",
                  severity: "warning",
                  enforcement: "notify-only",
                },
                exp_annotations: rule.annotations,
              },
            ],
          },
        ],
      },
      {
        interval: "1m",
        name: "a certificate with twenty-two days left stays quiet",
        input_series: [{ series: notAfter, values: "1900800+0x130" }],
        alert_rule_test: [
          {
            eval_time: "70m",
            alertname: expiryRuleTitle,
            exp_alerts: [],
          },
        ],
      },
    ],
  );
});

const flagServiceRule = async (title: string) => {
  const rule = allRules(
    await renderWithFlags({ "flag-service": true }),
  ).find((r) => r.title === title);
  assert.ok(rule, `${title} is rendered with flag-service on`);
  return rule;
};

test("the return-notice rule fires when the oldest open return notice is over an hour old, and stays quiet at fifty-nine minutes", async () => {
  const rule = await flagServiceRule("FlagServiceReturnNoticeOpenTooLong");
  assert.equal(rule.labels.enforcement, "notify-only");
  const age = "flag_service_oldest_return_notice_age_seconds";
  await runPromtool(
    [rule],
    [
      {
        interval: "1m",
        name: "an open return notice of 3660 seconds fires",
        input_series: [{ series: age, values: "3660x40" }],
        alert_rule_test: [
          {
            eval_time: "2m",
            alertname: rule.title,
            exp_alerts: [
              {
                exp_labels: { severity: "warning", enforcement: "notify-only" },
                exp_annotations: rule.annotations,
              },
            ],
          },
        ],
      },
      {
        interval: "1m",
        name: "an open return notice of 3540 seconds stays quiet",
        input_series: [{ series: age, values: "3540x40" }],
        alert_rule_test: [
          {
            eval_time: "2m",
            alertname: rule.title,
            exp_alerts: [],
          },
        ],
      },
    ],
  );
});

test("the hold rule fires when the oldest hold is over seven days old, and stays quiet at six days", async () => {
  const rule = await flagServiceRule("FlagServiceHoldTooOld");
  assert.equal(rule.labels.enforcement, "notify-only");
  const age = "flag_service_oldest_hold_age_seconds";
  await runPromtool(
    [rule],
    [
      {
        interval: "1m",
        name: "an oldest hold of 691200 seconds fires",
        input_series: [{ series: age, values: "691200x40" }],
        alert_rule_test: [
          {
            eval_time: "2m",
            alertname: rule.title,
            exp_alerts: [
              {
                exp_labels: { severity: "warning", enforcement: "notify-only" },
                exp_annotations: rule.annotations,
              },
            ],
          },
        ],
      },
      {
        interval: "1m",
        name: "an oldest hold of 518400 seconds stays quiet",
        input_series: [{ series: age, values: "518400x40" }],
        alert_rule_test: [
          {
            eval_time: "2m",
            alertname: rule.title,
            exp_alerts: [],
          },
        ],
      },
    ],
  );
});
