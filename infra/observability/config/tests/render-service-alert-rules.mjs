import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execute = promisify(execFile);

const CHART = "infra/charts/service-observability";
const RULES_CONFIGMAP = "kore-service-rules";
const RULES_KEY = "services.yaml";
const FIXTURE_SERVICES = ["shop"];
const OPERATORS = { gt: ">", lt: "<" };

export function alertFileOf(rendered) {
  const document = rendered
    .split(/^---$/m)
    .find((part) => part.includes(`name: ${RULES_CONFIGMAP}`));
  if (document === undefined) {
    throw new Error(
      `The chart output has no ${RULES_CONFIGMAP} ConfigMap. Render ${CHART} with helm template and check that its templates/rules.yaml still defines it.`,
    );
  }
  const marker = `  ${RULES_KEY}: |\n`;
  const start = document.indexOf(marker);
  if (start === -1) {
    throw new Error(
      `The ${RULES_CONFIGMAP} ConfigMap has no ${RULES_KEY} block. Check that ${CHART}/templates/rules.yaml still writes ${RULES_KEY} as a literal block.`,
    );
  }
  const text = document
    .slice(start + marker.length)
    .split("\n")
    .map((line) => line.replace(/^ {4}/, ""))
    .join("\n");
  return JSON.parse(text);
}

export async function renderServiceAlerts({ run = execute, chart, services }) {
  const { stdout } = await run("helm", [
    "template",
    "kore-service-observability",
    chart,
    "--namespace",
    "observability",
    "--set-json",
    `services=${JSON.stringify(services)}`,
  ]);
  return alertFileOf(stdout);
}

function prometheusRule(rule) {
  const query = rule.data.find((d) => d.refId === "A")?.model.expr;
  const evaluator = rule.data.find((d) => d.refId === "C")?.model
    .conditions?.[0]?.evaluator;
  if (!query || !evaluator) {
    throw new Error(
      `${rule.title} has no query and threshold, so it cannot become a Prometheus alert. Give it a query in refId A and one threshold condition in refId C, as ${CHART}/templates/rules.yaml does.`,
    );
  }
  const operator = OPERATORS[evaluator.type];
  if (operator === undefined) {
    throw new Error(
      `${rule.title} thresholds with \`${evaluator.type}\`, which has no PromQL operator. Add it to OPERATORS in infra/observability/config/tests/render-service-alert-rules.mjs.`,
    );
  }
  return {
    alert: rule.title,
    expr: `(${query}) ${operator} ${evaluator.params[0]}`,
    for: rule.for,
    labels: rule.labels,
    annotations: rule.annotations,
  };
}

export function prometheusRules(alertFile) {
  return {
    groups: alertFile.groups.map((group) => ({
      name: group.name,
      rules: group.rules.map(prometheusRule),
    })),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [out] = process.argv.slice(2);
  if (out === undefined) {
    console.error(
      "Name the file to write, for example: node infra/observability/config/tests/render-service-alert-rules.mjs infra/observability/config/tests/rendered/service-alerts.rules.yaml",
    );
    process.exit(1);
  }
  const alerts = await renderServiceAlerts({
    chart: CHART,
    services: FIXTURE_SERVICES,
  });
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, `${JSON.stringify(prometheusRules(alerts), null, 2)}\n`);
}
