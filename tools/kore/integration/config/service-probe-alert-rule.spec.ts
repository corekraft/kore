import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);

const observabilityChart = "infra/charts/service-observability";
const rulesConfigMap = "kore-service-rules";
const probeRule = "ServiceProbeFailed";

interface AlertRule {
  title: string;
  data: {
    refId: string;
    model: {
      expr?: string;
      conditions?: { evaluator: { type: string; params: number[] } }[];
    };
  }[];
  labels: Record<string, string>;
  annotations: Record<string, string>;
}

async function renderRules(...args: string[]): Promise<AlertRule[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "kore-service-observability",
    join(root, observabilityChart),
    "--namespace",
    "observability",
    ...args,
  ]);
  const document = stdout
    .split(/^---$/m)
    .find((part) => part.includes(`name: ${rulesConfigMap}`));
  assert.ok(document, `the ${rulesConfigMap} ConfigMap is rendered`);
  const marker = "  services.yaml: |\n";
  const start = document.indexOf(marker);
  assert.notEqual(start, -1, "the ConfigMap carries its services.yaml block");
  const text = document
    .slice(start + marker.length)
    .split("\n")
    .map((line) => line.replace(/^ {4}/, ""))
    .join("\n");
  const file = JSON.parse(text) as { groups: { rules: AlertRule[] }[] };
  return file.groups.flatMap((group) => group.rules);
}

function ruleTitled(rules: AlertRule[], title: string): AlertRule | undefined {
  return rules.find((rule) => rule.title === title);
}

const servicesShop = ["--set-json", 'services=["shop"]'];
const probeShop = ["--set-json", 'probeRuleServices=["shop"]'];

test("with service-probes on, a Service handed to the rule gets a notify-only ServiceProbeFailed that fires while its HTTPS probe reads below one", async () => {
  const rules = await renderRules(...servicesShop, ...probeShop);
  const rule = ruleTitled(rules, probeRule);
  assert.ok(rule, `the ${probeRule} rule is rendered`);
  assert.equal(rule.data[0]?.model.expr, 'probe_success{service="shop"}');
  assert.deepEqual(rule.data[1]?.model.conditions?.[0]?.evaluator, {
    type: "lt",
    params: [1],
  });
  assert.equal(rule.labels.enforcement, "notify-only");
  assert.equal(rule.labels.service, "shop");
  assert.equal(rule.annotations.summary, "Service shop fails its HTTPS probe");
});

test("with service-probes off, no Service gets a ServiceProbeFailed rule, and the other default rules still render", async () => {
  const rules = await renderRules(...servicesShop);
  assert.equal(ruleTitled(rules, probeRule), undefined);
  assert.ok(ruleTitled(rules, "ServiceUnavailable"));
});

test("with service-probes on, only the Services handed to the rule get one", async () => {
  const rules = await renderRules(
    "--set-json",
    'services=["shop","blog"]',
    ...probeShop,
  );
  const probeRules = rules.filter((rule) => rule.title === probeRule);
  assert.deepEqual(
    probeRules.map((rule) => rule.labels.service),
    ["shop"],
  );
});
