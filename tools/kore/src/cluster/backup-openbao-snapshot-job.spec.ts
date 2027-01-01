import { expect, test } from "vitest";
import { refuseForeignSnapshotJob } from "./backup-openbao.js";
import {
  buildOpenBaoSnapshotManifest,
  parseOpenBaoSnapshotManifest,
} from "./backup-openbao-manifest.js";

const CRON_JOB = "kore-backup-openbao-snapshot";
const JOB_OF_CRON_JOB = `${CRON_JOB}-29000000`;
const JOB_OF_OTHER_CRON_JOB = "kore-backup-daily-29000000";
const RECIPIENT = `age1${"q".repeat(58)}`;
const FILE = "2027-01-01T03-00-00Z.snap.age";

function dailyJobManifestOf(snapshotJob: string) {
  const written = buildOpenBaoSnapshotManifest({
    environment: "vps",
    createdAt: "2027-01-01T03:00:00.000Z",
    namespace: "openbao",
    cluster: "openbao",
    file: FILE,
    ciphertext: "-----BEGIN AGE ENCRYPTED FILE-----\nabc\n",
    kind: "off-host",
    recipients: [RECIPIENT],
    dumpVersion: "2.7.3",
    sealKeyId: "kore-vps-static-seal-1",
    snapshotJob,
  });
  return parseOpenBaoSnapshotManifest(
    JSON.stringify(written),
    `${FILE}.manifest.json`,
  );
}

test("the snapshot Job name check accepts the snapshotJob that a daily-job manifest carries, read back from its stored JSON", () => {
  const manifest = dailyJobManifestOf(JOB_OF_CRON_JOB);
  expect(() =>
    refuseForeignSnapshotJob(manifest.snapshotJob ?? "", CRON_JOB),
  ).not.toThrow();
});

test("the snapshot Job name check refuses the snapshotJob of a daily-job manifest whose name is not a Job of the CronJob, and names the CronJob", () => {
  const manifest = dailyJobManifestOf(JOB_OF_OTHER_CRON_JOB);
  expect(() =>
    refuseForeignSnapshotJob(manifest.snapshotJob ?? "", CRON_JOB),
  ).toThrow(
    `"${JOB_OF_OTHER_CRON_JOB}" is not a Job of the CronJob ${CRON_JOB}`,
  );
});
