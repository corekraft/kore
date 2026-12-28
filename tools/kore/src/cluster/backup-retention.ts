export const DAILY_RETENTION = 14;

const BACKUP_NAME =
  /^(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z)\.(?:sql|snap)\.age$/;

const DAY_PARTITION = /\/date=\d{4}-\d{2}-\d{2}$/;

export function prunableBackups(
  keys: readonly string[],
  keep: number = DAILY_RETENTION,
): string[] {
  const groups = new Map<string, { key: string; stamp: string }[]>();
  for (const key of keys) {
    const slash = key.lastIndexOf("/");
    const match = BACKUP_NAME.exec(key.slice(slash + 1));
    if (slash === -1 || match === null) {
      continue;
    }
    const prefix = key.slice(0, slash).replace(DAY_PARTITION, "");
    const group = groups.get(prefix) ?? [];
    group.push({ key, stamp: match[1]! });
    groups.set(prefix, group);
  }
  const selected: string[] = [];
  for (const group of groups.values()) {
    group.sort((a, b) => b.stamp.localeCompare(a.stamp));
    selected.push(...group.slice(keep).map(({ key }) => key));
  }
  return selected.sort();
}
