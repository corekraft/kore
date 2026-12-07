import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);

export const chartPath = "infra/observability/config";
export const templateFile = "templates/platform-alert-rules.yaml";
export const signalsValuesFile = "values-alerts.yaml";
export const configMapName = "kore-platform-alert-rules";
export const fileKey = "platform-alerts.yaml";
export const externalDnsFlag = "external-dns";
export const certificateFlag = "acme-dns01";
export const listenerSetsFlag = "service-listener-sets";
export const collectorFlag = "collector-health-alerts";
export const diskFlag = "prometheus-disk-alerts";
export const expiryRuleTitle = "CertificateExpiresWithin21Days";

export interface Evaluator {
  type: "lt" | "gt";
  params: number[];
}

export interface PlatformAlert {
  uid: string;
  title: string;
  condition: string;
  data: {
    refId: string;
    datasourceUid: string;
    model: {
      refId: string;
      expr?: string;
      conditions?: { evaluator: Evaluator }[];
    };
  }[];
  noDataState: string;
  execErrState: string;
  for: string;
  labels: Record<string, string>;
  annotations: Record<string, string>;
}

export interface PlatformGroup {
  orgId: number;
  name: string;
  folder: string;
  interval: string;
  rules: PlatformAlert[];
}

export async function render(
  chart: string,
  ...sets: string[]
): Promise<string> {
  const { stdout } = await run("helm", [
    "template",
    "kore-observability-config",
    chart,
    "--namespace",
    "observability",
    "--values",
    join(chart, signalsValuesFile),
    ...sets.flatMap((set) => ["--set-json", set]),
  ]);
  return stdout;
}

export async function chartDir(): Promise<string> {
  return join(await findRoot(), chartPath);
}

export async function chartWithoutAlerts(chart: string): Promise<string> {
  const copy = await mkdtemp(join(tmpdir(), "kore-observability-config-"));
  await cp(chart, copy, { recursive: true });
  await rm(join(copy, templateFile));
  return copy;
}

export async function renderWithBothFlags(): Promise<string> {
  return render(
    await chartDir(),
    JSON.stringify({
      features: { [externalDnsFlag]: true, [certificateFlag]: true },
    }),
  );
}

export async function renderWithFlags(
  features: Record<string, boolean>,
): Promise<string> {
  return render(await chartDir(), JSON.stringify({ features }));
}

export function alertDocument(rendered: string): string | undefined {
  return rendered
    .split(/^---$/m)
    .find((document) => document.includes(`name: ${configMapName}`));
}

export interface AlertFile {
  apiVersion: number;
  groups: PlatformGroup[];
}

function isAlertFile(value: unknown): value is AlertFile {
  return (
    typeof value === "object" &&
    value !== null &&
    "apiVersion" in value &&
    "groups" in value &&
    Array.isArray(value.groups)
  );
}

export function alertFile(rendered: string): AlertFile {
  const doc = alertDocument(rendered);
  assert.ok(doc, "the platform alert ConfigMap is rendered");
  const marker = `  ${fileKey}: |\n`;
  const body = doc.slice(doc.indexOf(marker) + marker.length);
  const text = body
    .split("\n")
    .map((line) => line.replace(/^ {4}/, ""))
    .join("\n");
  const parsed: unknown = JSON.parse(text);
  assert.ok(isAlertFile(parsed), "the ConfigMap holds a Grafana alerting file");
  return parsed;
}

export const allRules = (rendered: string): PlatformAlert[] =>
  alertFile(rendered).groups.flatMap((group) => group.rules);

export const ruleTitles = (rendered: string): string[] =>
  allRules(rendered).map((rule) => rule.title);

export function expressionOf(rule: PlatformAlert): string {
  const query = rule.data.find((d) => d.refId === "A");
  assert.ok(query?.model.expr, `${rule.title} queries an expression`);
  return query.model.expr;
}

export function thresholdOf(rule: PlatformAlert): Evaluator {
  const threshold = rule.data.find((d) => d.refId === "C");
  const evaluator = threshold?.model.conditions?.[0]?.evaluator;
  assert.ok(evaluator, `${rule.title} thresholds its query`);
  return evaluator;
}

export function prometheusRules(rules: PlatformAlert[]) {
  return {
    groups: [
      {
        name: "kore.platform.rendered",
        rules: rules.map((rule) => {
          const { type, params } = thresholdOf(rule);
          const op = type === "gt" ? ">" : "<";
          return {
            alert: rule.title,
            expr: `(${expressionOf(rule)}) ${op} ${params[0]}`,
            for: rule.for,
            labels: rule.labels,
            annotations: rule.annotations,
          };
        }),
      },
    ],
  };
}

export async function runPromtool(
  rules: PlatformAlert[],
  tests: unknown[],
): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "kore-platform-alert-rules-"));
  try {
    const rulesPath = join(dir, "platform-alerts.yaml");
    const testPath = join(dir, "platform-alerts.test.yaml");
    await writeFile(rulesPath, JSON.stringify(prometheusRules(rules)));
    await writeFile(
      testPath,
      JSON.stringify({
        rule_files: ["platform-alerts.yaml"],
        evaluation_interval: "1m",
        tests,
      }),
    );
    await run("promtool", ["check", "rules", rulesPath]);
    await run("promtool", ["test", "rules", testPath]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
