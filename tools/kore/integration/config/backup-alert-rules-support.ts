import assert from "node:assert/strict";
import {
  chartDir,
  render,
  type PlatformAlert,
} from "./platform-alert-rules-support.js";

export const backupFlag = "database-backups";
export const dataSourceConfigMap = "kore-backup-datasource";
export const dataSourceUid = "kore-backup-prometheus";
export const alertConfigMap = "kore-backup-alert-rules";
export const staleTitle = "KoreDatabaseBackupStale";
export const unreadableTitle = "KoreBackupNumbersUnreadable";

export const renderBackupChart = async (on: boolean): Promise<string> =>
  render(await chartDir(), JSON.stringify({ features: { [backupFlag]: on } }));

export const documentNamed = (
  rendered: string,
  name: string,
): string | undefined =>
  rendered
    .split(/^---$/m)
    .find((document) => document.split("\n").includes(`  name: ${name}`));

function dataOf<T>(document: string, key: string): T {
  const marker = `  ${key}: |\n`;
  const start = document.indexOf(marker);
  assert.notEqual(start, -1, `the ConfigMap holds ${key}`);
  const text = document
    .slice(start + marker.length)
    .split("\n")
    .map((line) => line.replace(/^ {4}/, ""))
    .join("\n");
  return JSON.parse(text) as T;
}

export function dataSourceOf(rendered: string): {
  datasources: { name: string; type: string; uid: string; url: string }[];
} {
  const document = documentNamed(rendered, dataSourceConfigMap);
  assert.ok(document, `${dataSourceConfigMap} is rendered`);
  return dataOf(document, "backup-datasource.yaml");
}

export function backupRules(rendered: string): PlatformAlert[] {
  const document = documentNamed(rendered, alertConfigMap);
  assert.ok(document, `${alertConfigMap} is rendered`);
  return dataOf<{ groups: { rules: PlatformAlert[] }[] }>(
    document,
    "backup-alerts.yaml",
  ).groups.flatMap((group) => group.rules);
}

export function ruleNamed(rendered: string, title: string): PlatformAlert {
  const found = backupRules(rendered).find((rule) => rule.title === title);
  assert.ok(found, `${title} is rendered`);
  return found;
}
