import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { judgeDrillRecord } from "../security/index.js";
import { s3ObjectAdmin } from "./backup-s3-admin.js";
import {
  FACTS,
  IDENTITY,
  OLDER_ID,
  OLDER_MANIFEST_KEY,
  OLDER_OBJECT,
  drillRecord,
  madeUpReader,
  manifestOf,
  options,
  repository,
  scriptedAdmin,
  scriptedRunner,
} from "./restore-openbao-read.fixture.js";
import { readOpenBaoRestore } from "./restore-openbao-read.js";

vi.mock("./backup-s3-admin.js", () => ({ s3ObjectAdmin: vi.fn() }));

const OLDER_FACTS = {
  ...FACTS,
  snapshotId: OLDER_ID,
  snapshotDate: "2026-12-19T04:05:06.000Z",
  ageHours: 32,
};

const OLDER_MANIFEST = manifestOf({
  createdAt: "2026-12-19T04:05:06.000Z",
  file: `${OLDER_ID}.snap.age`,
});

function fromOptions(from: string) {
  return options({
    identity: undefined,
    env: { SOPS_AGE_KEY_FILE: IDENTITY },
    from,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

test("with --from, the read takes the older snapshot the key names instead of the newest and returns that snapshot's facts", async () => {
  const { runner } = scriptedRunner();
  const { reader, read } = madeUpReader(drillRecord({ snapshotId: OLDER_ID }));
  const admin = scriptedAdmin({
    object: OLDER_OBJECT,
    manifest: OLDER_MANIFEST,
  });
  expect(
    await readOpenBaoRestore(
      repository(),
      runner,
      fromOptions(OLDER_OBJECT),
      reader,
      judgeDrillRecord,
    ),
  ).toEqual(OLDER_FACTS);
  expect(admin.list).not.toHaveBeenCalled();
  expect(admin.get.mock.calls.map(([key]) => key)).toEqual([
    OLDER_MANIFEST_KEY,
    OLDER_OBJECT,
  ]);
  expect(read).toHaveBeenCalledTimes(1);
});

test("with --from, the drill record must name the older snapshot, so one that names the newest is refused", async () => {
  const { runner } = scriptedRunner();
  const { reader } = madeUpReader(drillRecord());
  scriptedAdmin({ object: OLDER_OBJECT, manifest: OLDER_MANIFEST });
  await expect(
    readOpenBaoRestore(
      repository(),
      runner,
      fromOptions(OLDER_OBJECT),
      reader,
      judgeDrillRecord,
    ),
  ).rejects.toThrow(
    `the drill record snapshot id (snapshotId) is "2026-12-20T04-05-06Z", not "${OLDER_ID}", so the OpenBao restore did not run`,
  );
  expect(s3ObjectAdmin).toHaveBeenCalled();
});

test.each([
  [
    "a snapshot of another environment",
    `local/kore-openbao/openbao/raft/${OLDER_ID}.snap.age`,
  ],
  [
    "an object that is not an OpenBao snapshot",
    `nonprod/kore-openbao/openbao/raft/${OLDER_ID}.txt`,
  ],
  ["an empty key", ""],
] as const)(
  "with --from, refuses %s before reading the target or the drill record",
  async (_name, from) => {
    const { runner, calls } = scriptedRunner();
    const { reader, read } = madeUpReader();
    scriptedAdmin();
    await expect(
      readOpenBaoRestore(
        repository(),
        runner,
        fromOptions(from),
        reader,
        judgeDrillRecord,
      ),
    ).rejects.toThrow(
      /is not an OpenBao snapshot the nonprod backup target holds/,
    );
    expect(calls).toEqual([]);
    expect(s3ObjectAdmin).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  },
);
