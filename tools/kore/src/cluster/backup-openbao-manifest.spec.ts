import { expect, test } from "vitest";
import { buildBackupManifest } from "./backup-manifest.js";
import {
  buildOpenBaoSnapshotManifest,
  OpenBaoRefusedError,
  parseOpenBaoSnapshotManifest,
} from "./backup-openbao-manifest.js";
import { sha256 } from "./export-manifest.js";

const VPS = `age1${"q".repeat(58)}`;
const RECOVERY = `age1${"r".repeat(58)}`;
const CIPHER = "-----BEGIN AGE ENCRYPTED FILE-----\nabc\n";
const SEAL_KEY_ID = ["seal", "one"].join("-");

const input = {
  environment: "vps",
  createdAt: "2026-12-27T04:05:06.000Z",
  namespace: "kore-openbao",
  cluster: "openbao",
  file: "2026-12-27T04-05-06Z.snap.age",
  ciphertext: CIPHER,
  kind: "off-host" as const,
  recipients: [VPS, RECOVERY],
  dumpVersion: "2.5.0",
  sealKeyId: SEAL_KEY_ID,
};

function edited(
  text: string,
  change: (value: Record<string, unknown>) => void,
) {
  const value = JSON.parse(text) as Record<string, unknown>;
  change(value);
  return JSON.stringify(value);
}

test("the manifest names the raft snapshot, the bao dump tool and the seal key id, and carries no PostgreSQL major", () => {
  expect(buildOpenBaoSnapshotManifest(input)).toEqual({
    version: 1,
    environment: "vps",
    createdAt: "2026-12-27T04:05:06.000Z",
    recipient: `${VPS},${RECOVERY}`,
    contents: {
      kind: "openbao-raft-snapshot",
      namespace: "kore-openbao",
      cluster: "openbao",
      database: "raft",
      format: "raft-snapshot",
    },
    artifact: {
      file: "2026-12-27T04-05-06Z.snap.age",
      sha256: sha256(CIPHER),
      bytes: Buffer.byteLength(CIPHER),
    },
    target: { kind: "off-host" },
    recipients: [VPS, RECOVERY],
    dump: { tool: "bao", version: "2.5.0" },
    sealKeyId: SEAL_KEY_ID,
  });
});

test("the digest is of the stored ciphertext, so the manifest verifies the object it sits beside", () => {
  const manifest = buildOpenBaoSnapshotManifest(input);
  expect(manifest.artifact.sha256).toBe(sha256(CIPHER));
  expect(manifest.artifact.bytes).toBe(Buffer.byteLength(CIPHER));
});

test("a stored manifest parses back into the manifest it was built from", () => {
  const manifest = buildOpenBaoSnapshotManifest(input);
  expect(
    parseOpenBaoSnapshotManifest(
      JSON.stringify(manifest),
      "object.manifest.json",
    ),
  ).toEqual(manifest);
});

test("a manifest that is not JSON is refused with its key, and nothing is decrypted", () => {
  expect(() =>
    parseOpenBaoSnapshotManifest(
      "{not json",
      "vps/kore-openbao/openbao/raft/x.snap.age.manifest.json",
    ),
  ).toThrow(OpenBaoRefusedError);
  expect(() =>
    parseOpenBaoSnapshotManifest(
      "{not json",
      "vps/kore-openbao/openbao/raft/x.snap.age.manifest.json",
    ),
  ).toThrow(/x\.snap\.age\.manifest\.json.*nothing was decrypted/);
});

test("a database manifest is refused as a database backup, not an OpenBao snapshot", () => {
  const database = JSON.stringify(
    buildBackupManifest({
      environment: "vps",
      createdAt: "2026-12-27T04:05:06.000Z",
      namespace: "golden-path",
      cluster: "pg-main",
      database: "app",
      file: "2026-12-27T04-05-06Z.sql.age",
      ciphertext: CIPHER,
      kind: "off-host",
      recipients: [VPS],
      header: { postgresMajor: 17, dumpVersion: "18.1" },
    }),
  );
  expect(() =>
    parseOpenBaoSnapshotManifest(database, "key.manifest.json"),
  ).toThrow(
    /is a database backup, not an OpenBao snapshot.*nothing was decrypted/,
  );
});

test("a manifest of another kind of contents is refused, naming that kind", () => {
  const other = edited(
    JSON.stringify(buildOpenBaoSnapshotManifest(input)),
    (value) => {
      value["contents"] = {
        ...(value["contents"] as object),
        kind: "stage-ledger",
      };
    },
  );
  expect(() =>
    parseOpenBaoSnapshotManifest(other, "key.manifest.json"),
  ).toThrow(
    /holds contents of kind "stage-ledger", not an OpenBao raft snapshot/,
  );
});

test("a manifest with no seal key id is refused, and so is one with an empty seal key id", () => {
  const manifest = JSON.stringify(buildOpenBaoSnapshotManifest(input));
  const missing = edited(manifest, (value) => {
    delete value["sealKeyId"];
  });
  const empty = edited(manifest, (value) => {
    value["sealKeyId"] = "";
  });
  expect(() =>
    parseOpenBaoSnapshotManifest(missing, "key.manifest.json"),
  ).toThrow(OpenBaoRefusedError);
  expect(() =>
    parseOpenBaoSnapshotManifest(empty, "key.manifest.json"),
  ).toThrow(OpenBaoRefusedError);
});

test("the builder refuses an empty seal key id, and names where to read it", () => {
  expect(() =>
    buildOpenBaoSnapshotManifest({ ...input, sealKeyId: "" }),
  ).toThrow(/current_key_id/);
});

test("an OpenBao snapshot manifest carries the name of the Job that made it, as snapshotJob", () => {
  const manifest = buildOpenBaoSnapshotManifest({
    ...input,
    snapshotJob: "kore-backup-openbao-snapshot-29000000",
  });
  expect(manifest.snapshotJob).toBe("kore-backup-openbao-snapshot-29000000");
  expect(
    parseOpenBaoSnapshotManifest(
      JSON.stringify(manifest),
      "object.manifest.json",
    ),
  ).toEqual(manifest);
});

test("a manifest with no snapshotJob still parses, because manifests written before the field have none", () => {
  const manifest = buildOpenBaoSnapshotManifest(input);
  expect("snapshotJob" in manifest).toBe(false);
  expect(
    parseOpenBaoSnapshotManifest(
      JSON.stringify(manifest),
      "object.manifest.json",
    ),
  ).toEqual(manifest);
});

test("a manifest whose snapshotJob is not a string is refused with its key, and nothing is decrypted", () => {
  const manifest = edited(
    JSON.stringify(buildOpenBaoSnapshotManifest(input)),
    (value) => {
      value["snapshotJob"] = 29000000;
    },
  );
  expect(() =>
    parseOpenBaoSnapshotManifest(manifest, "key.manifest.json"),
  ).toThrow(/key\.manifest\.json.*snapshotJob.*nothing was decrypted/);
});
