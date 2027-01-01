import { beforeEach, expect, test, vi } from "vitest";
import { backupConfigFromEnv } from "./backup-config.js";
import { openbaoClient, runOpenBaoSnapshot } from "./backup-openbao.js";
import { runOpenBaoSnapshotFromFlags } from "./backup-openbao-wiring.js";
import { openbaoFetchFor } from "./backup-openbao-tls.js";
import { fakeRunner } from "./cluster-support.js";

vi.mock("./backup-config.js");
vi.mock("./backup-openbao.js");
vi.mock("./backup-openbao-tls.js");
vi.mock("./backup-s3.js");
vi.mock("./backup-freshness-api.js");

const NOW = new Date("2026-11-23T04:05:06.000Z");
const RECIPIENTS = ["age1vps", "age1recovery"];
const ADDRESS = "http://openbao.example:8200";
const TOKEN_PATH = "/var/run/secrets/openbao-login/token";
const FLAGS = {
  mode: "openbao-snapshot",
  environment: "vps",
  namespace: "openbao",
  cluster: "openbao",
  "seal-key-id": "kore-vps-static-seal-1",
  "openbao-snapshots": "on",
  recipient: RECIPIENTS,
};

beforeEach(() => {
  vi.mocked(backupConfigFromEnv).mockReturnValue({
    target: {
      endpoint: "https://s3.example.com",
      bucket: "backups",
      region: "eu-west-1",
      pathStyle: true,
    },
    credentials: { accessKeyId: "AK", secretAccessKey: "SK" },
    kind: "off-host",
  });
  vi.mocked(runOpenBaoSnapshot).mockResolvedValue({
    object: "vps/openbao/openbao/raft/x.snap.age",
    manifest: "vps/openbao/openbao/raft/x.snap.age.manifest.json",
  });
});

const SNAPSHOT_CRON_JOB = "kore-backup-openbao-snapshot";
const SNAPSHOT_JOB = `${SNAPSHOT_CRON_JOB}-29000000`;
const SNAPSHOT_NAMES = {
  KORE_SNAPSHOT_JOB: SNAPSHOT_JOB,
  KORE_SNAPSHOT_CRONJOB: SNAPSHOT_CRON_JOB,
};

test("the snapshot job runs with the names, seal key id and recipients it is given, and the kind of the configured target", async () => {
  await runOpenBaoSnapshotFromFlags(
    {
      env: {
        KORE_OPENBAO_ADDR: ADDRESS,
        KORE_OPENBAO_TOKEN_PATH: TOKEN_PATH,
        ...SNAPSHOT_NAMES,
      },
      runner: fakeRunner().runner,
      now: NOW,
    },
    FLAGS,
  );
  expect(openbaoClient).toHaveBeenCalledWith(ADDRESS, undefined);
  expect(runOpenBaoSnapshot).toHaveBeenCalledWith(expect.anything(), {
    environment: "vps",
    namespace: "openbao",
    cluster: "openbao",
    kind: "off-host",
    recipients: RECIPIENTS,
    sealKeyId: "kore-vps-static-seal-1",
    now: NOW,
    cronJob: SNAPSHOT_CRON_JOB,
    snapshotJob: SNAPSHOT_JOB,
  });
});

test("a run with no snapshot Job name refuses before anything is read, and names the downward API field the chart mounts", async () => {
  await expect(
    runOpenBaoSnapshotFromFlags(
      {
        env: {
          KORE_OPENBAO_ADDR: ADDRESS,
          KORE_OPENBAO_TOKEN_PATH: TOKEN_PATH,
          KORE_SNAPSHOT_CRONJOB: SNAPSHOT_CRON_JOB,
        },
        runner: fakeRunner().runner,
        now: NOW,
      },
      FLAGS,
    ),
  ).rejects.toThrow(
    "KORE_SNAPSHOT_JOB is not set: the chart reads the Job name of the pod through the downward API as metadata.labels['batch.kubernetes.io/job-name'] and hands it in under this name, so mount that field there, then run the snapshot again; nothing was read",
  );
  expect(runOpenBaoSnapshot).not.toHaveBeenCalled();
});

test("a run with no snapshot CronJob name refuses before anything is read, and names the variable the chart hands in", async () => {
  const error = await runOpenBaoSnapshotFromFlags(
    {
      env: {
        KORE_OPENBAO_ADDR: ADDRESS,
        KORE_OPENBAO_TOKEN_PATH: TOKEN_PATH,
        KORE_SNAPSHOT_JOB: SNAPSHOT_JOB,
      },
      runner: fakeRunner().runner,
      now: NOW,
    },
    FLAGS,
  ).catch((caught: unknown) => caught);
  expect(String(error)).toContain(
    "KORE_SNAPSHOT_CRONJOB is not set: the chart hands in the name of the snapshot CronJob under this name, so the job can check that its Job belongs to that CronJob; the platform-config chart sets it from backupJobs.openbaoSnapshotCronJob; check that value, update the platform, then run the snapshot again from its CronJob; nothing was read",
  );
  expect(String(error)).toContain("backupJobs.openbaoSnapshotCronJob");
  expect(String(error)).toContain("nothing was read");
  expect(runOpenBaoSnapshot).not.toHaveBeenCalled();
});

test("a run with no token path refuses before anything is read, and names the projected token it needs instead of the default token", async () => {
  await expect(
    runOpenBaoSnapshotFromFlags(
      {
        env: { KORE_OPENBAO_ADDR: ADDRESS },
        runner: fakeRunner().runner,
        now: NOW,
      },
      FLAGS,
    ),
  ).rejects.toThrow(
    "KORE_OPENBAO_TOKEN_PATH is not set: set it to the projected ServiceAccount token with the audience openbao that the snapshot login reads; OpenBao refuses the default token, so nothing was read",
  );
  expect(runOpenBaoSnapshot).not.toHaveBeenCalled();
});

test("a run with no seal key id refuses before anything is read, and names the flag", async () => {
  const { "seal-key-id": _sealKeyId, ...withoutSealKey } = FLAGS;
  await expect(
    runOpenBaoSnapshotFromFlags(
      {
        env: { KORE_OPENBAO_ADDR: ADDRESS },
        runner: fakeRunner().runner,
        now: NOW,
      },
      withoutSealKey,
    ),
  ).rejects.toThrow("--seal-key-id is required");
  expect(runOpenBaoSnapshot).not.toHaveBeenCalled();
});

test("no OpenBao address refuses before anything is read, and names the variable to set", async () => {
  await expect(
    runOpenBaoSnapshotFromFlags(
      { env: {}, runner: fakeRunner().runner, now: NOW },
      FLAGS,
    ),
  ).rejects.toThrow(
    "KORE_OPENBAO_ADDR is not set: set it to the address of the OpenBao server the snapshot reads, then run the snapshot again; nothing was read",
  );
  expect(runOpenBaoSnapshot).not.toHaveBeenCalled();
});

test("a run with no openbao-snapshots value refuses before anything is read, and names the flag the chart hands in", async () => {
  const { "openbao-snapshots": _flag, ...withoutFlag } = FLAGS;
  await expect(
    runOpenBaoSnapshotFromFlags(
      {
        env: {
          KORE_OPENBAO_ADDR: ADDRESS,
          KORE_OPENBAO_TOKEN_PATH: TOKEN_PATH,
        },
        runner: fakeRunner().runner,
        now: NOW,
      },
      withoutFlag,
    ),
  ).rejects.toThrow(
    "--openbao-snapshots is required: the chart hands the openbao-snapshots flag state to the job, so a run with no value refuses before anything is read",
  );
  expect(runOpenBaoSnapshot).not.toHaveBeenCalled();
});

test("a run with openbao-snapshots off refuses before anything is read, and says the chart renders the job only while the flag is on", async () => {
  await expect(
    runOpenBaoSnapshotFromFlags(
      {
        env: {
          KORE_OPENBAO_ADDR: ADDRESS,
          KORE_OPENBAO_TOKEN_PATH: TOKEN_PATH,
        },
        runner: fakeRunner().runner,
        now: NOW,
      },
      { ...FLAGS, "openbao-snapshots": "off" },
    ),
  ).rejects.toThrow(
    "--openbao-snapshots is off, so the openbao-snapshot mode refuses before anything is read: the chart renders the job only while the flag is on",
  );
  expect(runOpenBaoSnapshot).not.toHaveBeenCalled();
});

const HTTPS_ADDRESS = "https://openbao.example:8200";
const CA_FILE = "/var/run/secrets/openbao-ca/ca.crt";

test("an https address reads OpenBao through the transport that the TLS module gives for its CA file", async () => {
  const transport = vi.fn();
  vi.mocked(openbaoFetchFor).mockReturnValueOnce(transport);
  await runOpenBaoSnapshotFromFlags(
    {
      env: {
        KORE_OPENBAO_ADDR: HTTPS_ADDRESS,
        KORE_OPENBAO_TOKEN_PATH: TOKEN_PATH,
        KORE_OPENBAO_CA_FILE: CA_FILE,
        ...SNAPSHOT_NAMES,
      },
      runner: fakeRunner().runner,
      now: NOW,
    },
    FLAGS,
  );
  expect(openbaoFetchFor).toHaveBeenCalledWith(
    HTTPS_ADDRESS,
    expect.objectContaining({ KORE_OPENBAO_CA_FILE: CA_FILE }),
  );
  expect(openbaoClient).toHaveBeenCalledWith(HTTPS_ADDRESS, transport);
});
