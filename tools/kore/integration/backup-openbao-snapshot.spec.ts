import { expect, test } from "vitest";
import {
  runOpenBaoSnapshot,
  type OpenBaoClient,
} from "../src/cluster/backup-openbao.js";
import type { ObjectStore } from "../src/cluster/backup-s3.js";
import type { Runner, RunResult } from "../src/runtime/index.js";

const NOW = new Date("2026-11-23T04:05:06.000Z");
const VPS = ["age1", "q".repeat(58)].join("");
const RECOVERY = ["age1", "p".repeat(58)].join("");
const SNAPSHOT = Buffer.from([0, 255, 1, 2, 3]);
const ARMORED =
  "-----BEGIN AGE ENCRYPTED FILE-----\nFAKE\n-----END AGE ENCRYPTED FILE-----\n";
const OBJECT = "vps/openbao/openbao/raft/2026-11-23T04-05-06Z.snap.age";
const MANIFEST = `${OBJECT}.manifest.json`;

test("the snapshot is encrypted before the object is stored, and the manifest is stored after the object", async () => {
  const log: string[] = [];
  const openbao: OpenBaoClient = {
    login: async () => {
      log.push("login");
      return ["hvs", "fake-client-token"].join(".");
    },
    snapshot: async () => {
      log.push("snapshot");
      return SNAPSHOT;
    },
    version: async () => {
      log.push("version");
      return "2.7.3";
    },
  };
  const runner: Runner = {
    run: async (command: string, args: readonly string[], options) => {
      log.push(`run:${command}:${args.join(" ")}`);
      expect(options?.inputBytes).toEqual(SNAPSHOT);
      return { stdout: ARMORED, stderr: "", code: 0 } satisfies RunResult;
    },
  };
  const store: ObjectStore = {
    put: async (key: string) => {
      log.push(`put:${key}`);
    },
    list: async () => [],
  };
  await runOpenBaoSnapshot(
    {
      openbao,
      readJwt: async () => ["fake", "jwt"].join("."),
      runner,
      store,
      record: async () => {
        log.push("record");
      },
    },
    {
      environment: "vps",
      namespace: "openbao",
      cluster: "openbao",
      kind: "off-host",
      recipients: [VPS, RECOVERY],
      sealKeyId: "kore-vps-static-seal-1",
      now: NOW,
    },
  );
  expect(log).toEqual([
    "login",
    "snapshot",
    "version",
    `run:age:--armor --recipient ${VPS} --recipient ${RECOVERY}`,
    `put:${OBJECT}`,
    `put:${MANIFEST}`,
    "record",
  ]);
});
