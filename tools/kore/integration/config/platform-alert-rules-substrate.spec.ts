import assert from "node:assert/strict";
import { test } from "vitest";
import {
  allRules,
  renderWithFlags,
  runPromtool,
  type PlatformAlert,
} from "./platform-alert-rules-support.js";

const substrateFlag = "agent-substrate";
const ruleTitle = "AgentSubstrateContainerOOMKilled";

async function killedRules(on: boolean): Promise<PlatformAlert[]> {
  const rendered = await renderWithFlags({
    [substrateFlag]: on,
    "external-dns": true,
  });
  return allRules(rendered).filter((rule) => rule.title === ruleTitle);
}

function restarted(
  kind: "container" | "init_container",
  namespace: string,
  pod: string,
  container: string,
  reason: string,
) {
  const labels = `namespace="${namespace}", pod="${pod}", container="${container}"`;
  return [
    {
      series: `kube_pod_${kind}_status_restarts_total{${labels}}`,
      values: "0+0x5 1+0x20",
    },
    {
      series: `kube_pod_${kind}_status_last_terminated_reason{${labels}, reason="${reason}"}`,
      values: "1+0x26",
    },
  ];
}

const alertFor = (pod: string, container: string) => ({
  exp_labels: {
    severity: "warning",
    enforcement: "notify-only",
    namespace: "ate-system",
    pod,
    container,
  },
  exp_annotations: {
    summary: `Container ${container} of pod ${pod} in ate-system passed its memory limit, was killed and started again. Raise its value under memory in infra/charts/platform-substrate/values.yaml.`,
  },
});

test("renders no alert for a killed container of Agent Substrate while the flag is off", async () => {
  assert.deepEqual(await killedRules(false), []);
});

test("alerts on a container or sidecar of ate-system that was killed for its memory limit, and on no other restart", async () => {
  const rules = await killedRules(true);
  assert.equal(rules.length, 1);
  await runPromtool(rules, [
    {
      interval: "1m",
      input_series: [
        ...restarted(
          "container",
          "ate-system",
          "atelet-a",
          "atelet",
          "OOMKilled",
        ),
        ...restarted(
          "init_container",
          "ate-system",
          "atelet-a",
          "objectstore-plugin",
          "OOMKilled",
        ),
        ...restarted("container", "ate-system", "api-a", "api", "Error"),
        ...restarted("container", "other", "app-a", "app", "OOMKilled"),
      ],
      alert_rule_test: [
        {
          eval_time: "10m",
          alertname: ruleTitle,
          exp_alerts: [
            alertFor("atelet-a", "atelet"),
            alertFor("atelet-a", "objectstore-plugin"),
          ],
        },
      ],
    },
  ]);
});
