import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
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

const sharedDataSourceFile =
  "infra/environments/common/values/grafana-query-data.yaml";

interface SharedDataSource {
  isDefault?: boolean;
  type: string;
  uid: string;
}

async function sharedDataSources(): Promise<SharedDataSource[]> {
  const file = JSON.parse(
    await readFile(join(await findRoot(), sharedDataSourceFile), "utf8"),
  ) as {
    datasources: { "datasources.yaml": { datasources: SharedDataSource[] } };
  };
  return file.datasources["datasources.yaml"].datasources;
}

test("with database-backups off the render is the same bytes whatever observability-query-data says, and holds no backup document", async () => {
  const chart = await chartDir();
  const plain = await render(
    chart,
    JSON.stringify({ features: { "database-backups": false } }),
  );
  const withQueryData = await render(
    chart,
    JSON.stringify({
      features: { "database-backups": false, "observability-query-data": true },
    }),
  );
  expect(withQueryData).toBe(plain);
  expect(documentNamed(plain, dataSourceConfigMap)).toBeUndefined();
  expect(documentNamed(plain, alertConfigMap)).toBeUndefined();
});

test("with database-backups on and observability-query-data off, the backup rules query their own Prometheus data source, not the shared prometheus uid", async () => {
  const on = await renderBackupChart(true);
  expect(dataSourceOf(on).datasources).toEqual([
    expect.objectContaining({ uid: dataSourceUid, type: "prometheus" }),
  ]);
  for (const rule of backupRules(on)) {
    expect(rule.data[0]?.datasourceUid).toBe(dataSourceUid);
    expect(rule.data[0]?.datasourceUid).not.toBe("prometheus");
  }
});

test("with database-backups and observability-query-data both on, the backup rules read the uid of the shared Prometheus data source, which is the only default, and no backup data source renders", async () => {
  const both = await render(
    await chartDir(),
    JSON.stringify({
      features: { "database-backups": true, "observability-query-data": true },
    }),
  );
  const shared = await sharedDataSources();
  const prometheus = shared.filter((source) => source.type === "prometheus");
  expect(prometheus).toHaveLength(1);
  expect(shared.filter((source) => source.isDefault === true)).toEqual(
    prometheus,
  );
  expect(documentNamed(both, dataSourceConfigMap)).toBeUndefined();
  for (const rule of backupRules(both)) {
    expect(rule.data[0]?.datasourceUid).toBe(prometheus[0]?.uid);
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
