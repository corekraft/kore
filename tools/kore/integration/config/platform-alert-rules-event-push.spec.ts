import assert from "node:assert/strict";
import {
  alertDocument,
  allRules,
  alertFile,
  expressionOf,
  renderWithFlags,
  runPromtool,
  thresholdOf,
  type PlatformAlert,
} from "./platform-alert-rules-support.js";
import { test } from "vitest";

const eventPushFlag = "event-push-target";
const groupName = "kore.platform.event-push";
const ruleTitle = "KoreEventPushedNotice";
const ruleUid = "kore-platform-event-pushed";
const pushedExpression = "time() - kore_event_pushed_timestamp_seconds";
const pushedSummary =
  "Event {{ $labels.event }} was pushed to the shared push target less than fifteen minutes ago";
const noticeSeconds = 900;

function pushedRule(rules: PlatformAlert[]): PlatformAlert {
  const rule = rules.find((r) => r.title === ruleTitle);
  assert.ok(rule, `${ruleTitle} is rendered`);
  return rule;
}

test("with event-push-target off no platform alert file renders the event rule", async () => {
  const rendered = await renderWithFlags({ [eventPushFlag]: false });
  assert.equal(alertDocument(rendered), undefined);
});

test("with event-push-target on one notify-only rule renders in the Kore folder, in its own group", async () => {
  const file = alertFile(await renderWithFlags({ [eventPushFlag]: true }));
  assert.deepEqual(
    file.groups.map((g) => ({
      orgId: g.orgId,
      name: g.name,
      folder: g.folder,
      interval: g.interval,
    })),
    [{ orgId: 1, name: groupName, folder: "Kore", interval: "1m" }],
  );
  const rule = pushedRule(file.groups.flatMap((g) => g.rules));
  assert.equal(rule.uid, ruleUid);
  assert.equal(rule.for, "0s");
  assert.deepEqual(rule.labels, {
    severity: "warning",
    enforcement: "notify-only",
  });
});

test("the event rule reads the age of a pushed timestamp and notifies while it is younger than fifteen minutes", async () => {
  const rules = allRules(await renderWithFlags({ [eventPushFlag]: true }));
  const rule = pushedRule(rules);
  assert.deepEqual(thresholdOf(rule), { type: "lt", params: [noticeSeconds] });
  assert.equal(expressionOf(rule), pushedExpression);
  assert.equal(rule.annotations.summary, pushedSummary);
});

test("the event rule names no contact point, route, receiver or address", async () => {
  const rules = allRules(await renderWithFlags({ [eventPushFlag]: true }));
  const rule = pushedRule(rules);
  assert.equal(rule.labels.contact_point, undefined);
  assert.equal(rule.labels.receiver, undefined);
  assert.equal(rule.labels.route, undefined);
  assert.doesNotMatch(JSON.stringify(rule), /@|contactPoint|contact_point/);
});

test("the event rule fires for a pushed event younger than fifteen minutes and names it", async () => {
  const rules = allRules(await renderWithFlags({ [eventPushFlag]: true }));
  await runPromtool(
    rules.filter((r) => r.title === ruleTitle),
    [
      {
        interval: "1m",
        input_series: [
          {
            series:
              'kore_event_pushed_timestamp_seconds{event="activation-window",job="kore-event"}',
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
                  event: "activation-window",
                  job: "kore-event",
                },
                exp_annotations: {
                  summary:
                    "Event activation-window was pushed to the shared push target less than fifteen minutes ago",
                },
              },
            ],
          },
        ],
      },
    ],
  );
});

test("the event rule does not fire for a pushed event older than fifteen minutes", async () => {
  const rules = allRules(await renderWithFlags({ [eventPushFlag]: true }));
  await runPromtool(
    rules.filter((r) => r.title === ruleTitle),
    [
      {
        interval: "1m",
        input_series: [
          {
            series:
              'kore_event_pushed_timestamp_seconds{event="activation-window",job="kore-event"}',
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
