import * as fs from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";
import { host, removeScratch } from "./vps-ate-state-support.js";

vi.setConfig({ testTimeout: 120_000 });
afterEach(removeScratch);

const on = { ate_state_volume: true };

test("with the defaults, the host gets no filesystem and an empty directory that nothing can write to", async () => {
  const node = await host();
  await node.attachDisk();
  const result = await node.run();
  expect(result.code, result.output).toBe(0);
  expect(await node.calls()).toEqual(["chattr +i"]);
  expect(await fs.readdir(node.path("state"))).toEqual([]);
  expect(await node.unit()).toBeUndefined();
});

test("no filesystem is made while root can still write to the empty directory", async () => {
  const node = await host();
  await node.attachDisk();
  await node.write("lock-fails", "");
  const result = await node.run(on);
  expect(result.code).not.toBe(0);
  expect(result.output).toMatch("Root can still write to");
  expect(await node.calls()).toEqual(["chattr +i"]);
});

test("a directory that already holds files is refused and stays writable", async () => {
  const node = await host();
  await node.attachDisk();
  await fs.mkdir(node.path("state"));
  await node.write("state/actor", "kept");
  const result = await node.run(on);
  expect(result.code).not.toBe(0);
  expect(result.output).toMatch("holds files on the root disk");
  expect(await node.calls()).toEqual([]);
});

test("a directory that a filesystem covers keeps its actor files, and nothing locks it", async () => {
  const node = await host();
  await fs.mkdir(node.path("state"));
  await node.write("state/actor", "kept");
  await node.write("mounted", "");
  const result = await node.run();
  expect(result.code, result.output).toBe(0);
  expect(await node.calls()).toEqual([]);
  expect(await node.read("state/actor")).toBe("kept");
});

test("with the volume on, the empty disk is formatted and mounted before k3s at each start, on a directory locked first", async () => {
  const node = await host();
  await node.attachDisk();
  const result = await node.run(on);
  expect(result.code, result.output).toBe(0);
  expect(await node.calls()).toEqual([
    "chattr +i",
    "mkfs -L ate-state",
    "reload",
    "started var-lib-ate.mount enabled=True",
  ]);
  const unit = await node.unit();
  for (const line of [
    "Before=k3s.service",
    `What=${node.path("disk")}`,
    `Where=${node.path("state")}`,
    "Type=ext4",
    "Options=defaults,noatime",
  ]) {
    expect(unit).toContain(`${line}\n`);
  }
});

test("a second run formats and locks nothing again, and loads the unit again in case the first run stopped before that", async () => {
  const node = await host();
  await node.attachDisk();
  await node.run(on);
  const first = await node.calls();
  const result = await node.run(on);
  expect(result.code, result.output).toBe(0);
  expect(await node.calls()).toEqual([
    ...first,
    "reload",
    "started var-lib-ate.mount enabled=True",
  ]);
});

test("without the disk the run fails, and the directory stays locked with no mount", async () => {
  const node = await host();
  const result = await node.run(on);
  expect(result.code).not.toBe(0);
  expect(result.output).toMatch("is no block device on this host");
  expect(await node.calls()).toEqual(["chattr +i"]);
  expect(await node.unit()).toBeUndefined();
});

test("a file is never formatted or mounted in the place of a disk", async () => {
  const node = await host();
  await node.write("disk", "");
  const result = await node.run(on);
  expect(result.code).not.toBe(0);
  expect(result.output).toMatch("is no block device on this host");
  expect(await node.calls()).toEqual(["chattr +i"]);
});

test("the volume with no device set is refused with the value to set", async () => {
  const node = await host();
  const result = await node.run({ ...on, ate_state_device: "" });
  expect(result.code).not.toBe(0);
  expect(result.output).toMatch("Set ate_state_device to");
  expect(await node.unit()).toBeUndefined();
});

test.each([
  ["a partition table", "PTTYPE=gpt\n"],
  ["another filesystem", "TYPE=xfs\n"],
  ["an ext4 filesystem that the role did not make", "TYPE=ext4\nLABEL=k3s\n"],
])("a disk that holds %s is left alone and not mounted", async (_, holds) => {
  const node = await host();
  await node.attachDisk(holds);
  const result = await node.run(on);
  expect(result.code).not.toBe(0);
  expect(result.output).toMatch("holds data that this role did not make");
  expect(await node.calls()).toEqual(["chattr +i"]);
  expect(await node.read("disk")).toBe(holds);
  expect(await node.unit()).toBeUndefined();
});

test("a disk that is too small is refused before it is formatted", async () => {
  const node = await host();
  await node.attachDisk("", 29);
  const result = await node.run(on);
  expect(result.code).not.toBe(0);
  expect(result.output).toMatch("is smaller than 30 GiB");
  expect(await node.calls()).toEqual(["chattr +i"]);
});

test("check mode changes nothing, with the disk attached or not", async () => {
  const node = await host();
  const before = await node.run(on, { check: true });
  expect(before.code, before.output).toBe(0);
  await node.attachDisk();
  const after = await node.run(on, { check: true });
  expect(after.code, after.output).toBe(0);
  expect(await node.calls()).toEqual([]);
  expect(await node.read("disk")).toBe("");
  expect(await node.unit()).toBeUndefined();
});

test("the undo unmounts and removes the unit, and keeps the disk and the locked directory", async () => {
  const node = await host();
  await node.attachDisk();
  await node.run(on);
  const result = await node.run({ ate_state_remove: true });
  expect(result.code, result.output).toBe(0);
  expect((await node.calls()).slice(-2)).toEqual([
    "stopped var-lib-ate.mount enabled=False",
    "reload",
  ]);
  expect(await node.unit()).toBeUndefined();
  expect(await node.read("disk")).toContain("LABEL=ate-state");
  expect(await node.exists("immutable")).toBe(true);
});

test("a second undo makes systemd forget the unit again, in case the first one stopped before that", async () => {
  const node = await host();
  await node.run({ ate_state_remove: true });
  const first = await node.calls();
  const result = await node.run({ ate_state_remove: true });
  expect(result.code, result.output).toBe(0);
  expect(await node.calls()).toEqual([...first, "reload"]);
});

test("the volume and its undo together are refused before any change", async () => {
  const node = await host();
  await node.attachDisk();
  const result = await node.run({ ...on, ate_state_remove: true });
  expect(result.code).not.toBe(0);
  expect(result.output).toMatch("Set ate_state_volume to false");
  expect(await node.calls()).toEqual([]);
});

interface Play {
  hosts: string;
  roles?: (string | { role: string })[];
}

interface Inventory {
  all: { hosts: Record<string, Record<string, unknown> | null> };
}

async function hostsFile<T>(name: string): Promise<T> {
  const path = join(await findRoot(), "infra/hosts/vps", name);
  return parse(await fs.readFile(path, "utf8")) as T;
}

test("the k3s VMs get the role before k3s, and only the nonprod VM gets the volume", async () => {
  const plays = await hostsFile<Play[]>("epyc.yaml");
  const roles = plays.find((p) => p.hosts === "kore-prod:kore-nonprod")!.roles;
  expect(roles!.indexOf("ate-state")).toBeGreaterThan(-1);
  expect(roles!.indexOf("ate-state")).toBeLessThan(roles!.indexOf("k3s"));

  const { hosts } = (await hostsFile<Inventory>("inventory.yaml")).all;
  const withVolume = Object.entries(hosts)
    .filter(([, vars]) => vars?.["ate_state_volume"] === true)
    .map(([name]) => name);
  expect(withVolume).toEqual(["kore-nonprod"]);
});
