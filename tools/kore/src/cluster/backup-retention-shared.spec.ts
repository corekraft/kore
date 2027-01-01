import { expect, test } from "vitest";
import {
  fullSetRule,
  groupsOf,
  kindOf,
  missingSetClause,
  partialSetClause,
  planSnapshots,
  retentionReasonFrom,
  shortSetFailure,
} from "./backup-retention-shared.js";

const PREFIX = "vps/golden-path/pg-main/app";
const SNAPSHOT_PREFIX = "vps/openbao/openbao/raft";

function dumpOn(day: number): string {
  return `${PREFIX}/2026-11-${String(day).padStart(2, "0")}T02-00-00Z.sql.age`;
}

function snapshotOn(day: number): string {
  return `${SNAPSHOT_PREFIX}/2026-11-${String(day).padStart(2, "0")}T02-00-00Z.snap.age`;
}

test("kindOf reads the extension as a snapshot or a dump", () => {
  expect(kindOf("snap")).toBe("snapshot");
  expect(kindOf("sql")).toBe("dump");
});

test("groupsOf groups by kind and prefix, strips the day partition and skips keys that are not backups", () => {
  const service =
    "corekraft/platform/svc/flagger/environment=nonprod/database=flags";
  const keys = [
    dumpOn(1),
    dumpOn(2),
    `${dumpOn(1)}.manifest.json`,
    snapshotOn(1),
    `${service}/date=2026-11-01/2026-11-01T02-00-00Z.sql.age`,
    `${PREFIX}/notes.txt`,
  ];
  const groups = groupsOf(keys);
  expect([...groups.keys()]).toEqual([
    `dump ${PREFIX}`,
    `snapshot ${SNAPSHOT_PREFIX}`,
    `dump ${service}`,
  ]);
  expect(groups.get(`dump ${PREFIX}`)).toEqual([
    {
      key: dumpOn(1),
      prefix: PREFIX,
      kind: "dump",
      stamp: "2026-11-01T02-00-00Z",
    },
    {
      key: dumpOn(2),
      prefix: PREFIX,
      kind: "dump",
      stamp: "2026-11-02T02-00-00Z",
    },
  ]);
  expect(groups.get(`snapshot ${SNAPSHOT_PREFIX}`)).toEqual([
    {
      key: snapshotOn(1),
      prefix: SNAPSHOT_PREFIX,
      kind: "snapshot",
      stamp: "2026-11-01T02-00-00Z",
    },
  ]);
  expect(groups.get(`dump ${service}`)).toEqual([
    {
      key: `${service}/date=2026-11-01/2026-11-01T02-00-00Z.sql.age`,
      prefix: service,
      kind: "dump",
      stamp: "2026-11-01T02-00-00Z",
    },
  ]);
});

test("the rule texts name the files each kind needs", () => {
  expect(fullSetRule("dump")).toBe(
    "a backup counts only as a full set, so check that the backup job signs and uploads its manifest and signature",
  );
  expect(fullSetRule("snapshot")).toBe(
    "a snapshot counts only as a full set, so check that the snapshot job uploads its manifest beside the snapshot",
  );
});

test("missingSetClause names one group or several groups and the files of its kind", () => {
  expect(missingSetClause("dump", [PREFIX])).toBe(
    `no full set of dump, manifest and signature exists under ${PREFIX}: nothing in that group was selected; ${fullSetRule("dump")}`,
  );
  const second = `${PREFIX}-2`;
  expect(missingSetClause("snapshot", [PREFIX, second])).toBe(
    `no full set of snapshot and manifest exists under ${PREFIX}, ${second}: nothing in those groups was selected; ${fullSetRule("snapshot")}`,
  );
});

test("partialSetClause gives the count out of keep for one group", () => {
  expect(partialSetClause("dump", PREFIX, 1, 7)).toBe(
    `only 1 of 7 full sets exist under ${PREFIX}: nothing in that group was selected; ${fullSetRule("dump")}`,
  );
  expect(partialSetClause("snapshot", SNAPSHOT_PREFIX, 3, 14)).toBe(
    `only 3 of 14 full sets exist under ${SNAPSHOT_PREFIX}: nothing in that group was selected; ${fullSetRule("snapshot")}`,
  );
});

test("shortSetFailure names the group, the unverified sets and the key list fix", () => {
  const message = shortSetFailure({
    kind: "dump",
    prefix: PREFIX,
    verified: 1,
    keep: 2,
    unverified: [{ key: dumpOn(5), reason: "the signature does not verify" }],
    environment: "vps",
  });
  expect(message).toBe(
    `only 1 of 2 required sets verify under ${PREFIX}: nothing in that group was deleted; unverified sets: ${dumpOn(5)} (the signature does not verify); ${fullSetRule("dump")}. Check the signing key list of vps in tools/kore/src/cluster/backup-signing-keys.ts, then rerun kore backup prune --environment vps`,
  );
  expect(
    shortSetFailure({
      kind: "snapshot",
      prefix: SNAPSHOT_PREFIX,
      verified: 0,
      keep: 3,
      unverified: [],
      environment: "nonprod",
    }),
  ).toBe(
    `only 0 of 3 required sets verify under ${SNAPSHOT_PREFIX}: nothing in that group was deleted; ${fullSetRule("snapshot")}. Check the signing key list of nonprod in tools/kore/src/cluster/backup-signing-keys.ts, then rerun kore backup prune --environment nonprod`,
  );
});

test("retentionReasonFrom is undefined with no short group", () => {
  expect(retentionReasonFrom([], 14)).toBeUndefined();
});

test("retentionReasonFrom groups missing prefixes by kind and lists partial groups after them", () => {
  const reason = retentionReasonFrom(
    [
      { kind: "dump", prefix: `${PREFIX}/b`, full: 0 },
      { kind: "dump", prefix: `${PREFIX}/a`, full: 0 },
      { kind: "dump", prefix: PREFIX, full: 1 },
      { kind: "snapshot", prefix: SNAPSHOT_PREFIX, full: 2 },
    ],
    7,
  );
  expect(reason).toBe(
    `no full set of dump, manifest and signature exists under ${PREFIX}/a, ${PREFIX}/b: nothing in those groups was selected; ${fullSetRule("dump")}; only 1 of 7 full sets exist under ${PREFIX}: nothing in that group was selected; ${fullSetRule("dump")}; only 2 of 7 full sets exist under ${SNAPSHOT_PREFIX}: nothing in that group was selected; ${fullSetRule("snapshot")}, then rerun kore backup prune`,
  );
});

test("planSnapshots selects full sets past keep and incomplete sets older than the oldest kept set", () => {
  const keys = [
    snapshotOn(1),
    snapshotOn(2),
    `${snapshotOn(2)}.manifest.json`,
    snapshotOn(3),
    `${snapshotOn(3)}.manifest.json`,
    snapshotOn(4),
    `${snapshotOn(4)}.manifest.json`,
    snapshotOn(5),
  ];
  const group = groupsOf(keys).get(`snapshot ${SNAPSHOT_PREFIX}`)!;
  const plan = planSnapshots(group, 2, new Set(keys));
  expect(plan).toEqual({
    selected: [snapshotOn(2), snapshotOn(1)],
    full: 3,
  });
});

test("planSnapshots selects nothing and reports the full count when fewer full sets exist than keep", () => {
  const keys = [
    snapshotOn(1),
    snapshotOn(2),
    `${snapshotOn(2)}.manifest.json`,
    snapshotOn(3),
    `${snapshotOn(3)}.manifest.json`,
  ];
  const group = groupsOf(keys).get(`snapshot ${SNAPSHOT_PREFIX}`)!;
  expect(planSnapshots(group, 3, new Set(keys))).toEqual({
    selected: [],
    full: 2,
  });
});
