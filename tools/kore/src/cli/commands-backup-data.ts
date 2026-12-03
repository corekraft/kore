function notBuilt(subject: string, flag: string, ticket: number): Error {
  return new Error(
    `${subject} is not built yet: it is gated by the flag ${flag} and built by #${ticket}, so it refuses until then`,
  );
}

export function dataBackupCommand(): never {
  throw notBuilt("kore data backup", "database-backups", 1649);
}

export function dataCloneCommand(): never {
  throw notBuilt("kore data clone", "database-backups", 1657);
}

export function openbaoSnapshotRestoreCommand(): never {
  throw notBuilt("the OpenBao snapshot restore", "openbao-snapshots", 1660);
}
