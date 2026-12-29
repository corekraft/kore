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
    record: undefined as { version: number; snapshots: object[] } | undefined,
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
    new RegExp(
      `^Cannot read ${first}/.+: terminated\\. Run the Job again\\. If the cause repeats, start no agent sandbox and ask agent-runtime\\.$`,
    ),
  );
});

test("says to run again before it says to ask, when a read of the store stops", async () => {
  const world = cluster(golden(first));
  world.store.read = async function* () {
    yield Buffer.from("half");
    throw new Error("the connection was closed");
  };
  await expect(run("record", world)).rejects.toThrow(
    /: the connection was closed\. Recorded nothing\. Run the Job again\. If the cause repeats, start no agent sandbox and ask agent-runtime\. A new golden build does not remove a bad tag\. Only the rebuild steps of the record "Kore installs Agent Substrate from unchanged copies of its upstream files" remove it: they delete the database and the whole store, and they need the decision that they name\.$/,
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
  golden(second).forEach((data, key) => world.objects.set(key, data));
  await run("record", world);
  expect(world.state.record!.snapshots).toHaveLength(2);
  expect(world.state.record!.snapshots).toContainEqual(before);
});

test("adds nothing in verify mode, and fails on a snapshot with no entry", async () => {
  const world = await recorded(golden(first));
  golden(second).forEach((data, key) => world.objects.set(key, data));
  const outcome = await run("verify", world);
  expect(outcome.passed).toBe(false);
  expect(outcome.lines).toContain(`${second}/checkpoint.img.zstd different`);
  expect(world.state.writes).toBe(1);
});

test.each(["record", "verify"])(
  "fails in %s mode when a recorded snapshot is gone from the store",
  async (mode) => {
    const world = await recorded(golden(first), golden(second));
    const before = structuredClone(world.state.record);
    golden(second).forEach((_, key) => world.objects.delete(key));
    const outcome = await run(mode, world);
    expect(outcome.passed).toBe(false);
    expect(outcome.lines).toContain(`${second}/checkpoint.img.zstd different`);
    expect(world.state.record).toEqual(before);
    expect(world.state.writes).toBe(1);
  },
);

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

test("verifies an unchanged store and writes nothing", async () => {
  const world = await recorded(golden(first));
  const outcome = await run("verify", world);
  expect(outcome).toEqual({
    passed: true,
    lines: [
      `${first}/checkpoint.img.zstd equal`,
      `${first}/manifest.json equal`,
      "result equal",
    ],
  });
  expect(world.state.writes).toBe(1);
});

test.each([
  [
    "a changed object",
    (objects: Map<string, Buffer>) =>
      objects.set(`${tags}${first}/manifest.json`, Buffer.from("{}")),
    `${first}/manifest.json different`,
  ],
  [
    "a missing object",
    (objects: Map<string, Buffer>) =>
      objects.delete(`${tags}${first}/checkpoint.img.zstd`),
    `${first}/checkpoint.img.zstd different`,
  ],
  [
    "an extra object",
    (objects: Map<string, Buffer>) =>
      objects.set(
        `${tags}${first}/pages.img.zstd`,
        zstdCompressSync(checkpoint),
      ),
    `${first}/pages.img.zstd different`,
  ],
  [
    "a snapshot with no entry",
    (objects: Map<string, Buffer>) =>
      golden(second).forEach((data, key) => objects.set(key, data)),
    `${second}/manifest.json different`,
  ],
])("fails verify on %s", async (_, change, line) => {
  const world = await recorded(golden(first));
  change(world.objects);
  const outcome = await run("verify", world);
  expect(outcome.passed).toBe(false);
  expect(outcome.lines).toContain(line);
  expect(outcome.lines.at(-1)).toBe("result different");
});

test("fails verify when there is no entry", async () => {
  const outcome = await run("verify", cluster(golden(first)));
  expect(outcome.passed).toBe(false);
  expect(outcome.lines.at(-1)).toBe("result different");
});

test.each(["record", "verify"])(
  "says in %s mode to start no agent sandbox and what to do, when the store differs",
  async (mode) => {
    const world = await recorded(golden(first));
    world.objects.set(`${tags}${first}/manifest.json`, Buffer.from("{}"));
    const outcome = await run(mode, world);
    expect(outcome.lines.at(-2)).toBe(
      'Start no agent sandbox. Ask agent-runtime why the store differs from the ConfigMap golden-snapshot-digests. If the store was rebuilt, do the rebuild steps of the record "Kore installs Agent Substrate from unchanged copies of its upstream files": they remove the old entries and record the new snapshots.',
    );
  },
);

test.each([
  [
    "record",
    "If a golden build runs, run the Job again later. If none runs, ask agent-runtime.",
  ],
  [
    "verify",
    'Start no agent sandbox. Ask agent-runtime why. If the store was lost, do the rebuild steps of the record "Kore installs Agent Substrate from unchanged copies of its upstream files".',
  ],
])(
  "refuses to %s a store that holds no golden snapshot, and says what to do",
  async (mode, next) => {
    await expect(run(mode, cluster())).rejects.toThrow(
      `The store holds no golden snapshot under s3://${bucket}/${tags}. ${next}`,
    );
  },
);

const rebuild =
  'Only the rebuild steps of the record "Kore installs Agent Substrate from unchanged copies of its upstream files" remove it: they delete the database and the whole store, and they need the decision that they name.';

test.each([
  [
    "with no manifest",
    (objects: Map<string, Buffer>) =>
      objects.delete(`${tags}${first}/manifest.json`),
    `has no manifest.json, so its upload is not complete. Recorded nothing. If an upload still runs, run the Job again later. If the tag stays incomplete, start no agent sandbox. A new golden build does not remove this tag. `,
  ],
  [
    "with an object of another kind",
    (objects: Map<string, Buffer>) =>
      objects.set(`${tags}${first}/notes.txt`, Buffer.from("notes")),
    "holds notes.txt, which is neither manifest.json nor a .zstd object. Recorded nothing. Start no agent sandbox, and find out what wrote it. A new golden build does not remove this tag. ",
  ],
])("does not record a snapshot %s", async (_, change, cause) => {
  const world = cluster(golden(first));
  change(world.objects);
  await expect(run("record", world)).rejects.toThrow(`${cause}${rebuild}`);
  expect(world.state.writes).toBe(0);
});

test("refuses a mode that it does not know", async () => {
  await expect(run("write", cluster(golden(first)))).rejects.toThrow(
    "Give record or verify.",
  );
});

test("prints no digest", async () => {
  const world = await recorded(golden(first));
  const outcome = await run("verify", world);
  expect(outcome.lines.join("\n")).not.toContain(sha256(manifest));
});
