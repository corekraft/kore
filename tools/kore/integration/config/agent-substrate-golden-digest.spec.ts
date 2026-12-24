import { createHash } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { zstdCompressSync } from "node:zlib";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const scripts = "infra/charts/platform-substrate/files/golden-digest";
const bucket = "ate-golden";
const tags = "atespaces/agent-runtime/tags/";
const first = "6b1f2c9e-4d7a-4f0b-9a3e-2c8d5e1f7a90";
const second = "0c2a7e11-9d3b-4a6f-8b21-5e4c9d7f3a12";
const now = () => "2026-12-30T10:00:00Z";

interface Recorded {
  name: string;
  size: number;
  sha256: string;
  contentSize: number;
  contentSha256: string;
}

interface Snapshot {
  snapshotUri: string;
  recordedAt: string;
  objects: Recorded[];
}

interface Outcome {
  lines: string[];
  passed: boolean;
}

const sha256 = (data: Buffer) =>
  createHash("sha256").update(data).digest("hex");

const manifest = Buffer.from('{"snapshotFiles":["checkpoint.img"]}');
const checkpoint = Buffer.from("made-up checkpoint state");

function golden(tag: string) {
  return new Map([
    [`${tags}${tag}/manifest.json`, manifest],
    [`${tags}${tag}/checkpoint.img.zstd`, zstdCompressSync(checkpoint)],
  ]);
}

function cluster(...snapshots: Map<string, Buffer>[]) {
  const objects = new Map(snapshots.flatMap((snapshot) => [...snapshot]));
  const state = {
    record: undefined as { version: number; snapshots: Snapshot[] } | undefined,
    writes: 0,
  };
  return {
    objects,
    state,
    store: {
      bucket,
      list: async (prefix: string) =>
        [...objects.keys()].filter((key) => key.startsWith(prefix)).sort(),
      read: async function* (key: string) {
        const data = objects.get(key)!;
        yield data.subarray(0, 5);
        yield data.subarray(5);
      },
    },
    ledger: {
      read: async () => ({
        record: structuredClone(state.record),
        version: state.writes,
      }),
      write: async (record: typeof state.record) => {
        state.record = structuredClone(record);
        state.writes += 1;
      },
    },
  };
}

async function run(
  mode: string,
  { store, ledger }: ReturnType<typeof cluster>,
): Promise<Outcome> {
  const url = pathToFileURL(join(await findRoot(), scripts, "record.mjs"));
  const { digestRun } = await import(url.href);
  return digestRun({ mode, atespace: "agent-runtime", store, ledger, now });
}

async function recorded(...snapshots: Map<string, Buffer>[]) {
  const world = cluster(...snapshots);
  await run("record", world);
  return world;
}

test("records the size and digest of each object and of its unpacked file", async () => {
  const world = cluster(golden(first));
  const outcome = await run("record", world);
  const packed = zstdCompressSync(checkpoint);
  expect(outcome.passed, outcome.lines.join("\n")).toBe(true);
  expect(world.state.record).toEqual({
    version: 1,
    snapshots: [
      {
        snapshotUri: `s3://${bucket}/${tags}${first}`,
        recordedAt: now(),
        objects: [
          {
            name: "checkpoint.img.zstd",
            size: packed.length,
            sha256: sha256(packed),
            contentSize: checkpoint.length,
            contentSha256: sha256(checkpoint),
          },
          {
            name: "manifest.json",
            size: manifest.length,
            sha256: sha256(manifest),
            contentSize: manifest.length,
            contentSha256: sha256(manifest),
          },
        ],
      },
    ],
  });
});

test("records nothing for a snapshot file that does not unpack", async () => {
  const snapshot = golden(first);
  snapshot.set(`${tags}${first}/pages.img.zstd`, Buffer.from("junk"));
  const world = cluster(snapshot);
  await expect(run("record", world)).rejects.toThrow(
    `Cannot read or unpack ${first}/pages.img.zstd`,
  );
  expect(world.state.writes).toBe(0);
});

test("says to run again, when a read of a recorded object stops in verify mode", async () => {
  const world = await recorded(golden(first));
  world.store.read = async function* () {
    yield Buffer.from("half");
    throw new Error("terminated");
  };
  await expect(run("verify", world)).rejects.toThrow(
    new RegExp(`^Cannot read ${first}/.+: terminated\\. Run the Job again\\.$`),
  );
});

test("says to run again before it says to build again, when a read of the store stops", async () => {
  const world = cluster(golden(first));
  world.store.read = async function* () {
    yield Buffer.from("half");
    throw new Error("the connection was closed");
  };
  await expect(run("record", world)).rejects.toThrow(
    /: the connection was closed\. Recorded nothing\. Run the Job again\. If the cause repeats, build the golden snapshot again\.$/,
  );
});

test("says different for a snapshot file that no longer unpacks", async () => {
  const world = await recorded(golden(first));
  world.objects.set(`${tags}${first}/checkpoint.img.zstd`, Buffer.from("junk"));
  const outcome = await run("verify", world);
  expect(outcome.lines).toContain(`${first}/checkpoint.img.zstd different`);
});

test("adds nothing and writes nothing when the record holds each snapshot", async () => {
  const world = await recorded(golden(first));
  const outcome = await run("record", world);
  expect(outcome.passed).toBe(true);
  expect(world.state.writes).toBe(1);
});

test("adds a new snapshot and leaves each older entry as it is", async () => {
  const world = await recorded(golden(first));
  const before = world.state.record!.snapshots[0];
  for (const [key, data] of golden(second)) {
    world.objects.set(key, data);
  }
  await run("record", world);
  expect(world.state.record!.snapshots).toHaveLength(2);
  expect(world.state.record!.snapshots).toContainEqual(before);
});

test("never changes an entry, and fails when the store differs from it", async () => {
  const world = await recorded(golden(first));
  const before = structuredClone(world.state.record);
  world.objects.set(
    `${tags}${first}/checkpoint.img.zstd`,
    zstdCompressSync(Buffer.from("changed checkpoint state")),
  );
  const outcome = await run("record", world);
  expect(outcome.passed).toBe(false);
  expect(outcome.lines).toContain(`${first}/checkpoint.img.zstd different`);
  expect(world.state.record).toEqual(before);
  expect(world.state.writes).toBe(1);
});
