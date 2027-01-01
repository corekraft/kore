import { expect, test, vi } from "vitest";
import * as cluster from "./index.js";
import {
  assertExpectedCluster,
  clusterAbsent,
  clusterDestroy,
  clusterStatus,
  clusterStop,
  clusterUp,
  ClusterUnavailableError,
} from "./cluster.js";
import { startBackupRun } from "./backup-request-job.js";
import { recordRestoreDrill } from "./backup-drill-record.js";
import { exportRetainedData } from "./export.js";
import { hasVerifiedExport, newestVerifiedExport } from "./export-manifest.js";
import {
  assertRunningK3dMatchesOverlay,
  k3dClusterInfo,
} from "./k3d-cluster.js";
import { refuseNonLoopbackPorts } from "./k3d-loopback.js";
import { restoreRetainedData } from "./restore.js";
import { purgeRetainedResources, retainedResources } from "./retained.js";
import { judgeDrillRecord } from "./drill-record-rule.js";
import {
  openBaoDrillRecordReader,
  readOpenBaoRestore,
} from "./restore-openbao-read.js";
import {
  kubectlRestoreObjectReader,
  refuseIfRestoreObjectsAbsent,
} from "./restore-openbao-objects.js";

vi.mock("./cluster.js");
vi.mock("./export.js");
vi.mock("./export-manifest.js");
vi.mock("./k3d-cluster.js");
vi.mock("./restore.js");
vi.mock("./retained.js");

const BARREL_ENTRIES = [
  "ACCESS_KEY_ID",
  "ACME_ACCOUNT_KEY_SECRETS",
  "ClusterUnavailableError",
  "ObjectExistsError",
  "SECRET_ACCESS_KEY",
  "assertCertificateCaptureEnabled",
  "assertExpectedCluster",
  "assertManagedCluster",
  "assertRunningK3dMatchesOverlay",
  "backedUpDatabases",
  "backupJobNamespace",
  "backupJobPolicy",
  "backupObject",
  "backupStamp",
  "buildBackupManifest",
  "buildCanaryRecord",
  "canaryRecordErrors",
  "captureCertificateSecret",
  "certificateCaptureFlag",
  "certificateSecrets",
  "clusterAbsent",
  "clusterDestroy",
  "clusterStatus",
  "clusterStop",
  "clusterUp",
  "credentialFromDocument",
  "databaseBackupsFlag",
  "databaseRecoveryPointMinutes",
  "decryptBackup",
  "encryptDump",
  "exportRecipients",
  "exportRetainedData",
  "freshnessNamespace",
  "guardDestroy",
  "hasVerifiedExport",
  "isR2Endpoint",
  "judgeDrillRecord",
  "k3dClusterInfo",
  "kubectlRestoreObjectReader",
  "newestVerifiedExport",
  "openBaoDrillRecordReader",
  "openbaoClient",
  "openbaoDumpSigner",
  "pruneBackups",
  "purgeRetainedResources",
  "r2BackupLock",
  "readFreshness",
  "readOpenBaoRestore",
  "recordRestoreDrill",
  "refuseGate",
  "refuseIfRestoreObjectsAbsent",
  "refuseNonLoopbackPorts",
  "restorable",
  "restorableBackup",
  "restoreFromTarget",
  "restoreRetainedData",
  "retainedResources",
  "runBackup",
  "runCanaryProbe",
  "runOnDemandBackup",
  "runOpenBaoSnapshot",
  "runWeeklyRestoreDrill",
  "s3ObjectAdmin",
  "s3ObjectStore",
  "serializeCanaryRecord",
  "stageLedgerCopy",
  "startBackupRun",
  "verifySignedManifest",
];

test("the cluster barrel exposes exactly the cluster domain's public entry points", () => {
  expect(Object.keys(cluster).sort()).toEqual(BARREL_ENTRIES);
});

test("each cluster barrel entry is the function or class its module exports", () => {
  expect(cluster.assertExpectedCluster).toBe(assertExpectedCluster);
  expect(cluster.assertRunningK3dMatchesOverlay).toBe(
    assertRunningK3dMatchesOverlay,
  );
  expect(cluster.clusterAbsent).toBe(clusterAbsent);
  expect(cluster.clusterDestroy).toBe(clusterDestroy);
  expect(cluster.clusterStatus).toBe(clusterStatus);
  expect(cluster.clusterStop).toBe(clusterStop);
  expect(cluster.clusterUp).toBe(clusterUp);
  expect(cluster.ClusterUnavailableError).toBe(ClusterUnavailableError);
  expect(cluster.exportRetainedData).toBe(exportRetainedData);
  expect(cluster.hasVerifiedExport).toBe(hasVerifiedExport);
  expect(cluster.judgeDrillRecord).toBe(judgeDrillRecord);
  expect(cluster.k3dClusterInfo).toBe(k3dClusterInfo);
  expect(cluster.kubectlRestoreObjectReader).toBe(kubectlRestoreObjectReader);
  expect(cluster.openBaoDrillRecordReader).toBe(openBaoDrillRecordReader);
  expect(cluster.readOpenBaoRestore).toBe(readOpenBaoRestore);
  expect(cluster.refuseIfRestoreObjectsAbsent).toBe(
    refuseIfRestoreObjectsAbsent,
  );
  expect(cluster.refuseNonLoopbackPorts).toBe(refuseNonLoopbackPorts);
  expect(cluster.newestVerifiedExport).toBe(newestVerifiedExport);
  expect(cluster.restoreRetainedData).toBe(restoreRetainedData);
  expect(cluster.retainedResources).toBe(retainedResources);
  expect(cluster.purgeRetainedResources).toBe(purgeRetainedResources);
  expect(cluster.recordRestoreDrill).toBe(recordRestoreDrill);
  expect(cluster.startBackupRun).toBe(startBackupRun);
});
