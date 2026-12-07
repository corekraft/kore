import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import {
  alertFile,
  allRules,
  diskFlag,
  expressionOf,
  thresholdOf,
} from "./platform-alert-rules-support.js";

const run = promisify(execFile);

type Json = Record<string, any>;

const diskOn = `features.${diskFlag}=true`;

async function renderChart(...sets: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "kore-test",
    join(root, "infra/observability/config"),
    "--namespace",
    "observability",
    "--values",
    join(root, "infra/observability/config/values-alerts.yaml"),
    ...sets.flatMap((set) => ["--set-json", set]),
  ]);
  return stdout;
}

function diskRuleFile(rendered: string): Json {
  const lines = rendered
    .slice(rendered.indexOf("name: kore-prometheus-disk-rules"))
    .split("\n");
  const header = lines.indexOf("  disk.yaml: |");
  assert.notEqual(header, -1, "the ConfigMap carries disk.yaml");
  const body: string[] = [];
  for (const line of lines.slice(header + 1)) {
    if (line !== "" && !line.startsWith("    ")) {
      break;
    }
    body.push(line.slice(4));
  }
  return JSON.parse(body.join("\n"));
}

function rulesNamed(file: Json, kind: "alert" | "record"): Json[] {
  const groups: Json[] = file["groups"];
  return groups.flatMap((group) => {
    const rules: Json[] = group["rules"];
    return rules.filter((rule) => rule[kind] !== undefined);
  });
}

test("with prometheus-disk-alerts off the observability chart renders no disk ConfigMap and no free-space series, and keeps the platform rules as before", async () => {
  const rendered = await renderChart(`features.${diskFlag}=false`);
  assert.doesNotMatch(rendered, /name: kore-prometheus-disk-rules/);
  assert.doesNotMatch(rendered, /kore:node_filesystem_free_ratio/);
  assert.match(rendered, /name: kore-prometheus-rules/);
});

test("with prometheus-disk-alerts on the observability chart renders the disk ConfigMap", async () => {
  const rendered = await renderChart(diskOn);
  assert.match(rendered, /name: kore-prometheus-disk-rules/);
  assert.match(rendered, /name: kore-prometheus-rules/);
});

test("the disk rule file holds no alert once the two disk alerts move to Grafana, and keeps both recorded series", async () => {
  const file = diskRuleFile(await renderChart(diskOn));
  assert.deepEqual(rulesNamed(file, "alert"), []);
  const records = rulesNamed(file, "record").map((rule) => rule["record"]);
  assert.deepEqual(records, [
    "kore:node_filesystem_free_ratio",
    "kore:volume_fill_ratio",
  ]);
});

test("the two disk alerts render as Grafana-managed rules, each notify-only", async () => {
  const rules = allRules(await renderChart(diskOn));
  const titles = rules.map((rule) => rule.title).sort();
  assert.deepEqual(titles, [
    "KoreNodeFilesystemCritical",
    "KoreVolumeFillHigh",
  ]);
  for (const rule of rules) {
    assert.equal(rule.labels["enforcement"], "notify-only", rule.title);
  }
});

test("the disk alert thresholds are chart values: 85 percent volume fill and 90 percent node filesystem", async () => {
  const rules = allRules(await renderChart(diskOn));
  const rule = (name: string) => rules.find((r) => r.title === name);
  const fill = rule("KoreVolumeFillHigh");
  const node = rule("KoreNodeFilesystemCritical");
  assert.ok(fill && node);
  assert.equal(expressionOf(fill), "kore:volume_fill_ratio");
  assert.deepEqual(thresholdOf(fill), { type: "gt", params: [0.85] });
  assert.equal(expressionOf(node), "1 - kore:node_filesystem_free_ratio");
  assert.deepEqual(thresholdOf(node), { type: "gt", params: [0.9] });
});

test("moving a threshold value moves the alert, so the number is never a literal in the rule", async () => {
  const rules = allRules(
    await renderChart(
      diskOn,
      "disk.volumeFillPercent=70",
      "disk.nodeFilesystemCriticalPercent=80",
    ),
  );
  const rule = (name: string) => rules.find((r) => r.title === name);
  const fill = rule("KoreVolumeFillHigh");
  const node = rule("KoreNodeFilesystemCritical");
  assert.ok(fill && node);
  assert.deepEqual(thresholdOf(fill), { type: "gt", params: [0.7] });
  assert.deepEqual(thresholdOf(node), { type: "gt", params: [0.8] });
});

test("the free-space series the activation floor reads is recorded from cAdvisor's root filesystem, and the volume fill from kubelet volume stats", async () => {
  const file = diskRuleFile(await renderChart(diskOn));
  const records = new Map(
    rulesNamed(file, "record").map((rule) => [rule["record"], rule["expr"]]),
  );
  const free = records.get("kore:node_filesystem_free_ratio");
  assert.ok(free, "kore:node_filesystem_free_ratio is recorded");
  assert.match(free, /container_fs_usage_bytes\{id="\/"/);
  assert.match(free, /container_fs_limit_bytes\{id="\/"/);
  assert.match(free, /^min by \(instance\)/);
  const fill = records.get("kore:volume_fill_ratio");
  assert.ok(fill, "kore:volume_fill_ratio is recorded");
  assert.match(fill, /kubelet_volume_stats_used_bytes/);
  assert.match(fill, /kubelet_volume_stats_capacity_bytes/);
});

test("the disk alerts read only recorded series, and name no raw metric", async () => {
  const rules = allRules(await renderChart(diskOn));
  for (const rule of rules) {
    assert.doesNotMatch(
      expressionOf(rule),
      /container_|kubelet_/,
      `${rule.title} reads a recorded series`,
    );
  }
  assert.equal(alertFile(await renderChart(diskOn)).groups.length, 1);
});
