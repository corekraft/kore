import { expect, test } from "vitest";
import {
  dataBackupCommand,
  dataCloneCommand,
  openbaoSnapshotRestoreCommand,
} from "./commands-backup-data.js";

test("kore data backup refuses until #1649 builds it, naming database-backups", () => {
  expect(() => dataBackupCommand()).toThrow(
    "kore data backup is not built yet: it is gated by the flag database-backups and built by #1649, so it refuses until then",
  );
});

test("kore data clone refuses until #1657 builds it, naming database-backups", () => {
  expect(() => dataCloneCommand()).toThrow(
    "kore data clone is not built yet: it is gated by the flag database-backups and built by #1657, so it refuses until then",
  );
});

test("the OpenBao snapshot restore refuses until #1660 builds it, naming openbao-snapshots", () => {
  expect(() => openbaoSnapshotRestoreCommand()).toThrow(
    "the OpenBao snapshot restore is not built yet: it is gated by the flag openbao-snapshots and built by #1660, so it refuses until then",
  );
});
