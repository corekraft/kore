import assert from "node:assert/strict";
import { appendFile, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  makeSandbox,
  type Sandbox,
} from "./vps-agent-runner-spike-devmapper-script-support.js";
import { POOL } from "./vps-agent-runner-spike-devmapper-support.js";

const CREATING = /--find|dmsetup create/;

function creations(calls: readonly string[]): string[] {
  return calls.filter((line) => CREATING.test(line));
}

export async function assertSecondRunChangesNothing(): Promise<void> {
  const box = await makeSandbox();
  try {
    const first = box.run();
    assert.equal(first.status, 0, first.stderr);
    assert.ok(!first.stdout.includes("no change"), first.stdout);
    const data = join(box.dir, "data.img");
    const meta = join(box.dir, "metadata.img");
    await appendFile(data, "KEEP-DATA");
    await appendFile(meta, "KEEP-META");
    const sizes = [(await stat(data)).size, (await stat(meta)).size];
    const before = await box.calls();
    assert.equal(creations(before).length, 3);
    const second = box.run();
    assert.equal(second.status, 0, second.stderr);
    assert.equal(second.stdout.trim(), "no change");
    assert.deepEqual(
      [(await stat(data)).size, (await stat(meta)).size],
      sizes,
      "a second run must not truncate a file that exists",
    );
    assert.deepEqual(
      creations((await box.calls()).slice(before.length)),
      [],
      "a second run must not attach a loop device or create the pool again",
    );
  } finally {
    await box.cleanup();
  }
}

export async function assertOnlyTheMissingPoolIsCreated(): Promise<void> {
  const box = await makeSandbox();
  try {
    assert.equal(box.run().status, 0);
    await rm(join(box.state, `pool.${POOL}`));
    const before = await box.calls();
    const again = box.run();
    assert.equal(again.status, 0, again.stderr);
    const added = (await box.calls()).slice(before.length);
    assert.deepEqual(
      added.filter((line) => line.includes("--find")),
      [],
      "a loop device that is attached must not be attached again when only the pool is missing",
    );
    assert.equal(
      added.filter((line) => line.startsWith("dmsetup create")).length,
      1,
    );
  } finally {
    await box.cleanup();
  }
}

async function deviceOf(box: Sandbox, file: string): Promise<string> {
  const key = join(box.dir, file).replaceAll("/", "_");
  return (await readFile(join(box.state, `loop.${key}`), "utf8")).trim();
}

export async function assertTableOfThePool(): Promise<void> {
  const box = await makeSandbox({ data: "8M", metadata: "1M" });
  try {
    assert.equal(box.run().status, 0);
    const created = (await box.calls()).filter((line) =>
      line.startsWith("dmsetup create"),
    );
    assert.equal(created.length, 1);
    const data = await deviceOf(box, "data.img");
    const meta = await deviceOf(box, "metadata.img");
    assert.notEqual(data, meta);
    const sectors = (8 * 1024 * 1024) / 512;
    assert.equal(
      created[0],
      `dmsetup create ${POOL} --table 0 ${sectors} thin-pool ${meta} ${data} 128 32768 1 skip_block_zeroing`,
    );
  } finally {
    await box.cleanup();
  }
}
