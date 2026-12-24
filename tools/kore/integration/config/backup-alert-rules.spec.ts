import { expect, test } from "vitest";
import {
  alertConfigMap,
  backupRules,
  dataSourceConfigMap,
  dataSourceOf,
  dataSourceUid,
  documentNamed,
  renderBackupChart,
  ruleNamed,
  staleTitle,
  unreadableTitle,
} from "./backup-alert-rules-support.js";
import {
  alertDocument,
  chartDir,
  render,
} from "./platform-alert-rules-support.js";

test("with database-backups off the observability config renders no backup data source and no backup rule", async () => {
  const off = await renderBackupChart(false);
  expect(documentNamed(off, dataSourceConfigMap)).toBeUndefined();
  expect(documentNamed(off, alertConfigMap)).toBeUndefined();
});

test("with database-backups on the backup rules query their own Prometheus data source, not the shared prometheus uid", async () => {
  const on = await renderBackupChart(true);
  expect(dataSourceOf(on).datasources).toEqual([
    expect.objectContaining({ uid: dataSourceUid, type: "prometheus" }),
  ]);
  for (const rule of backupRules(on)) {
    expect(rule.data[0]?.datasourceUid).toBe(dataSourceUid);
    expect(rule.data[0]?.datasourceUid).not.toBe("prometheus");
  }
});

test("with database-backups on both backup rules alert when their data is missing or the query fails", async () => {
  const on = await renderBackupChart(true);
  for (const title of [staleTitle, unreadableTitle]) {
    const rule = ruleNamed(on, title);
    expect(rule.noDataState).toBe("Alerting");
    expect(rule.execErrState).toBe("Alerting");
  }
});

test("the unreadable alarm says the watcher cannot read the numbers, and never says backup missing", async () => {
  const summary = ruleNamed(await renderBackupChart(true), unreadableTitle)
    .annotations.summary;
  expect(summary).toContain("the watcher cannot read the backup numbers");
  expect(summary).not.toMatch(/backup missing/i);
});

test("with database-backups on the five platform alert rules render as they do with it off", async () => {
  const chart = await chartDir();
  const flags = { "external-dns": true, "acme-dns01": true };
  const off = await render(
    chart,
    JSON.stringify({ features: { ...flags, "database-backups": false } }),
  );
  const on = await render(
    chart,
    JSON.stringify({ features: { ...flags, "database-backups": true } }),
  );
  expect(alertDocument(on)).toBe(alertDocument(off));
});
