import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);

const collectorFlag = "collector-health-alerts";
const platformKey = "platform.yaml";
const collectorAlerts = [
  "KoreCollectorDown",
  "KoreCollectorQueueNearCapacity",
  "KoreCollectorDroppedData",
  "KoreCollectorRefusingData",
  "KoreCollectorExporterFailure",
];

async function renderRules(collector: boolean): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "kore-test",
    join(root, "infra/observability/config"),
    "--namespace",
    "observability",
    "--set-json",
    `features.${collectorFlag}=${collector}`,
  ]);
  return stdout;
}

function prometheusRulesConfigMap(rendered: string): string {
  const start = rendered.indexOf("name: kore-prometheus-rules");
  assert.notEqual(start, -1, "the chart renders kore-prometheus-rules");
  const end = rendered.indexOf("\n---", start);
  return end === -1 ? rendered.slice(start) : rendered.slice(start, end);
}

function platformRuleBlock(configMap: string): unknown {
  const lines = configMap.split("\n");
  const header = lines.indexOf(`  ${platformKey}: |`);
  assert.notEqual(header, -1, `kore-prometheus-rules carries ${platformKey}`);
  const body: string[] = [];
  for (const line of lines.slice(header + 1)) {
    if (line !== "" && !line.startsWith("    ")) {
      break;
    }
    body.push(line.slice(4));
  }
  return JSON.parse(body.join("\n"));
}

function alertNames(platform: unknown): string[] {
  const groups = (platform as { groups: { rules: { alert?: string }[] }[] })
    .groups;
  return groups.flatMap((group) =>
    group.rules.flatMap((rule) => (rule.alert ? [rule.alert] : [])),
  );
}

test("with collector-health-alerts on, the Prometheus rule ConfigMap holds no KoreCollector alerting rule", async () => {
  const configMap = prometheusRulesConfigMap(await renderRules(true));
  assert.doesNotMatch(configMap, /KoreCollector/);
});

test("with collector-health-alerts on, the platform rule key stays loaded as an empty group list", async () => {
  const configMap = prometheusRulesConfigMap(await renderRules(true));
  assert.match(configMap, /^  platform\.yaml: "groups: \[\]\\n"$/m);
});

test("with collector-health-alerts off, the platform rule key still holds the five collector alerts", async () => {
  const configMap = prometheusRulesConfigMap(await renderRules(false));
  assert.deepEqual(alertNames(platformRuleBlock(configMap)), collectorAlerts);
});

test("the service rule file loads whether or not collector-health-alerts is on", async () => {
  for (const collector of [true, false]) {
    const configMap = prometheusRulesConfigMap(await renderRules(collector));
    assert.match(configMap, /^  services\.yaml: \|$/m);
  }
});
