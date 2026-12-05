import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../../src/config/index.js";

const run = promisify(execFile);

const verdictConfigMapNamespace = "observability";

const verdictConfigMapName = (
  outcome: string,
  app: string,
  flag: string,
  window: string,
): string => `kore-window-verdict-${outcome}-${app}-${flag}-${window}`;

const contractOutcomes = ["refuted", "inconclusive"];
const contractWindows = ["dark", "flag-proof"];
const notContractOutcomes = ["confirmed", "pending"];
const notContractWindows = ["weekly", "flag"];

async function renderVerdictRule(): Promise<string> {
  const chart = join(await findRoot(), "infra/observability/config");
  const { stdout } = await run("helm", [
    "template",
    "kore-observability-config",
    chart,
    "--namespace",
    "observability",
    "--set-json",
    JSON.stringify({ features: { "window-verdict-alerts": true } }),
  ]);
  return stdout;
}

function verdictExpression(rendered: string): string {
  const document = rendered
    .split(/^---$/m)
    .find((doc) => doc.includes("name: kore-platform-alert-rules"));
  assert.ok(document, "the platform alert ConfigMap is rendered");
  const marker = "  platform-alerts.yaml: |\n";
  const start = document.indexOf(marker);
  assert.ok(start >= 0, "the platform alert file is rendered");
  const body = document
    .slice(start + marker.length)
    .split("\n")
    .map((line) => line.replace(/^ {4}/, ""))
    .join("\n");
  const file = JSON.parse(body) as {
    groups: {
      rules: {
        uid: string;
        data: { refId: string; model: { expr?: string } }[];
      }[];
    }[];
  };
  const rule = file.groups
    .flatMap((group) => group.rules)
    .find((r) => r.uid === "kore-platform-window-verdict");
  assert.ok(rule, "the verdict notice rule is rendered");
  const query = rule.data.find((d) => d.refId === "A");
  assert.ok(query?.model.expr, "the verdict notice rule queries an expression");
  return query.model.expr;
}

function renderedNamePattern(expression: string): RegExp {
  const selector = /configmap=~"([^"]+)"/.exec(expression);
  assert.ok(selector, "the rule selects ConfigMaps by a name pattern");
  return new RegExp(`^(?:${selector[1]})$`);
}

test("the rule's name pattern selects every verdict ConfigMap the writer names for a refuted or inconclusive outcome in a dark or flag-proof window", async () => {
  const pattern = renderedNamePattern(
    verdictExpression(await renderVerdictRule()),
  );
  for (const outcome of contractOutcomes) {
    for (const window of contractWindows) {
      const name = verdictConfigMapName(
        outcome,
        "hello-app",
        "proof-provenance",
        window,
      );
      assert.match(name, pattern, `${name} is selected`);
    }
  }
});

test("the rule's name pattern does not select a confirmed verdict, another outcome, or another window", async () => {
  const pattern = renderedNamePattern(
    verdictExpression(await renderVerdictRule()),
  );
  for (const outcome of notContractOutcomes) {
    const name = verdictConfigMapName(
      outcome,
      "hello-app",
      "proof-provenance",
      "dark",
    );
    assert.doesNotMatch(name, pattern, `${name} is not selected`);
  }
  for (const window of notContractWindows) {
    const name = verdictConfigMapName(
      "refuted",
      "hello-app",
      "proof-provenance",
      window,
    );
    assert.doesNotMatch(name, pattern, `${name} is not selected`);
  }
});

test("the rule reads verdict ConfigMaps in the observability namespace the contract states", async () => {
  const expression = verdictExpression(await renderVerdictRule());
  assert.ok(
    expression.includes(`namespace="${verdictConfigMapNamespace}"`),
    "the rule selects the contract namespace",
  );
});
