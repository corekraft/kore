import * as fs from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";
import { host, removeScratch } from "./vps-ate-state-support.js";

vi.setConfig({ testTimeout: 120_000 });
afterEach(removeScratch);

test("the host gets an empty directory that nothing can write to", async () => {
  const node = await host();
  const result = await node.run();
  expect(result.code, result.output).toBe(0);
  expect(await node.calls()).toEqual(["chattr +i"]);
  expect(await fs.readdir(node.path("state"))).toEqual([]);
});

test("a second run locks nothing again", async () => {
  const node = await host();
  await node.run();
  const result = await node.run();
  expect(result.code, result.output).toBe(0);
  expect(await node.calls()).toEqual(["chattr +i"]);
});

test("the run stops while root can still write to the empty directory", async () => {
  const node = await host();
  await node.write("lock-fails", "");
  const result = await node.run();
  expect(result.code).not.toBe(0);
  expect(result.output).toMatch("Root can still write to");
});

test("a directory that already holds files is refused and stays writable", async () => {
  const node = await host();
  await fs.mkdir(node.path("state"));
  await node.write("state/actor", "kept");
  const result = await node.run();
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

test("check mode changes nothing", async () => {
  const node = await host();
  const result = await node.run({}, { check: true });
  expect(result.code, result.output).toBe(0);
  expect(await node.calls()).toEqual([]);
});

interface Play {
  hosts: string;
  roles?: (string | { role: string })[];
}

test("the k3s VMs get the role before k3s", async () => {
  const path = join(await findRoot(), "infra/hosts/vps/epyc.yaml");
  const plays = parse(await fs.readFile(path, "utf8")) as Play[];
  const roles = plays.find((p) => p.hosts === "kore-prod:kore-nonprod")!.roles;
  expect(roles!.indexOf("ate-state")).toBeGreaterThan(-1);
  expect(roles!.indexOf("ate-state")).toBeLessThan(roles!.indexOf("k3s"));
});
