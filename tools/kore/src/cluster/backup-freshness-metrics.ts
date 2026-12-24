import type { ApiRequest } from "./backup-freshness-store.js";
import {
  freshnessConfigMap,
  freshnessNamespace,
  lastSuccessTimestampMetric,
  type FreshnessRecord,
} from "./backup-records.js";

export const expectedDatabaseMetric = "kore_backup_expected";

const freshnessConfigMapPath = `/api/v1/namespaces/${freshnessNamespace}/configmaps/${freshnessConfigMap}`;

export function expectedDatabasesOf(env: NodeJS.ProcessEnv): string[] {
  const raw = env["KORE_BACKUP_DATABASES"];
  if (raw === undefined) {
    throw new Error(
      "KORE_BACKUP_DATABASES is not set, so the watcher cannot tell which databases to expect. Kore sets it from backupJob.databases in the platform-config chart while database-backups is on",
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = undefined;
  }
  if (
    !Array.isArray(parsed) ||
    !parsed.every((name) => typeof name === "string")
  ) {
    throw new Error(
      `KORE_BACKUP_DATABASES must be a JSON array of database names, for example ["leads"], but it is "${raw}"`,
    );
  }
  return parsed;
}

function labelled(metric: string, database: string, value: number): string {
  return `${metric}{database=${JSON.stringify(database)}} ${value}`;
}

export function backupMetricsText(
  databases: readonly string[],
  records: ReadonlyMap<string, FreshnessRecord>,
): string {
  const expected = databases.map((database) =>
    labelled(expectedDatabaseMetric, database, 1),
  );
  const successes = databases.flatMap((database) => {
    const record = records.get(database);
    const seconds =
      record === undefined ? Number.NaN : Date.parse(record.time) / 1000;
    return Number.isFinite(seconds)
      ? [labelled(lastSuccessTimestampMetric, database, seconds)]
      : [];
  });
  return [...expected, ...successes].map((line) => `${line}\n`).join("");
}

export async function readFreshnessRecords(
  request: ApiRequest,
): Promise<Map<string, FreshnessRecord>> {
  const response = await request("GET", freshnessConfigMapPath);
  if (response.status === 404) {
    return new Map();
  }
  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      `reading the freshness record ConfigMap ${freshnessConfigMap} in ${freshnessNamespace} failed with HTTP ${response.status}: ${response.body.trim()}. The watcher's Role in ${freshnessNamespace} must grant get on that ConfigMap`,
    );
  }
  const configMap = JSON.parse(response.body) as {
    data?: Record<string, string>;
  };
  return new Map(
    Object.entries(configMap.data ?? {}).map(([database, value]) => [
      database,
      JSON.parse(value) as FreshnessRecord,
    ]),
  );
}
