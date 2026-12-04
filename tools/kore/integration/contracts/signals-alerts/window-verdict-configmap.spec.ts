import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../../src/config/index.js";

const run = promisify(execFile);

const verdictConfigMapNamespace = "observability";

const verdictConfigMapNamePattern =
  /^kore-window-verdict-(refuted|inconclusive)-[a-z][a-z0-9.-]*-(dark|flag-proof)$/;

const verdictConfigMapName = (
  outcome: string,
  app: string,
  flag: string,
  window: string,
): string => `kore-window-verdict-${outcome}-${app}-${flag}-${window}`;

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

test("the verdict ConfigMap is named kore-window-verdict-<outcome>-<app>-<flag>-<window> for a refuted or inconclusive outcome", () => {
  assert.match(
    verdictConfigMapName("refuted", "hello-app", "proof-provenance", "dark"),
    verdictConfigMapNamePattern,
  );
  assert.match(
    verdictConfigMapName(
      "inconclusive",
      "hello-app",
      "proof-provenance",
      "flag-proof",
    ),
    verdictConfigMapNamePattern,
  );
});

test("a confirmed verdict or an unknown window is not a name the rule reads", () => {
  assert.doesNotMatch(
    verdictConfigMapName("confirmed", "hello-app", "proof-provenance", "dark"),
    verdictConfigMapNamePattern,
  );
  assert.doesNotMatch(
    verdictConfigMapName("refuted", "hello-app", "proof-provenance", "weekly"),
    verdictConfigMapNamePattern,
  );
});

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

test("the rule reads verdict ConfigMaps in the observability namespace under the name the contract states", async () => {
  const expression = verdictExpression(await renderVerdictRule());
  assert.ok(
    expression.includes(`namespace="${verdictConfigMapNamespace}"`),
    "the rule selects the contract namespace",
  );
  assert.ok(
    expression.includes(
      'configmap=~"kore-window-verdict-(refuted|inconclusive)-[a-z0-9.-]+-(dark|flag-proof)"',
    ),
    "the rule selects the contract name pattern",
  );
});
