import type { ApiRequest } from "./backup-freshness-store.js";
import {
  freshnessConfigMap,
  freshnessNamespace,
  isBackupRecord,
  lastSuccessTimestampMetric,
  type FreshnessRecord,
} from "./backup-records.js";

export const expectedDatabaseMetric = "kore_backup_expected";

const freshnessConfigMapPath = `/api/v1/namespaces/${freshnessNamespace}/configmaps/${freshnessConfigMap}`;

export function expectedDatabasesOf(env: NodeJS.ProcessEnv): string[] {
  const raw = env["KORE_BACKUP_DATABASES"];
  if (raw === undefined) {
    throw new Error(
      "KORE_BACKUP_DATABASES is not set, so the watcher cannot tell which databases to expect. To fix: apply the platform config that ships it, which sets the variable from backupJob.databases while database-backups is on",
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
  const where = `the freshness record ConfigMap ${freshnessConfigMap} in ${freshnessNamespace}`;
  if (response.status < 200 || response.status >= 300) {
    const remedy =
      response.status === 401 || response.status === 403
        ? `The watcher's Role in ${freshnessNamespace} must grant get on that ConfigMap`
        : `Fix the API error above; /metrics answers 500 until the read succeeds`;
    throw new Error(
      `reading ${where} failed with HTTP ${response.status}: ${response.body.trim()}. ${remedy}`,
    );
  }
  const configMap = parseJson<{ data?: Record<string, string> }>(
    response.body,
    `the body of ${where}`,
  );
  return new Map(
    Object.entries(configMap.data ?? {}).map(([database, value]) => [
      database,
      parseRecord(database, value, where),
    ]),
  );
}

function parseRecord(
  database: string,
  text: string,
  where: string,
): FreshnessRecord {
  const what = `the record of ${database} in ${where}`;
  const parsed = parseJson<unknown>(text, what);
  if (!isBackupRecord(parsed)) {
    throw new Error(
      `${what} is not a backup record: it must be a JSON object with database, manifestDigest, sizeBytes and time. Run a new backup, which writes the record again, or fix the ConfigMap by hand`,
    );
  }
  return parsed;
}

function parseJson<T>(text: string, what: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(
      `${what} is not JSON, so the watcher cannot read it. Run a new backup, which writes the record again, or fix the ConfigMap by hand`,
    );
  }
}
