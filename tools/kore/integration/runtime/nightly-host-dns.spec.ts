import { expect, test } from "vitest";
import { run, useNightlySandbox } from "../../src/testing/index.js";

useNightlySandbox();

const linux = { KORE_NIGHTLY_HOST_OS: "Linux" };

test("on a Linux host only the platform zone is routed to the cluster's DNS, on a link with a routable address and no default route, before the first local up", () => {
  const { status, calls } = run(["test:live:a"], [], linux);
  expect(status).toBe(0);
  const route = [
    "sudo ip link add kdns-nightly type dummy",
    "sudo ip address add 198.18.53.53/32 dev kdns-nightly",
    "sudo ip link set kdns-nightly up",
    "sudo resolvectl dns kdns-nightly 127.0.0.1:1053",
    "sudo resolvectl domain kdns-nightly ~kore.internal",
    "sudo resolvectl default-route kdns-nightly no",
  ].map((call) => calls.indexOf(call));
  const firstUp = calls.findIndex((call) => call.startsWith("kore local up"));
  expect(route.every((index) => index >= 0 && index < firstUp)).toBe(true);
  expect(route).toEqual([...route].sort((a, b) => a - b));
});

test("cleanup deletes the route link after the profile is purged", () => {
  const { status, calls } = run(["test:live:a"], [], linux);
  expect(status).toBe(0);
  expect(calls.slice(-2)).toEqual([
    "kore local down --environment nightly --prune --purge-data",
    "sudo ip link del kdns-nightly",
  ]);
});

test("a route link left by an earlier run is removed before the new one is added, so a rerun converges", () => {
  const { status, calls } = run(["test:live:a"], [], linux);
  expect(status).toBe(0);
  const removed = calls.indexOf("sudo ip link del kdns-nightly");
  expect(removed).toBeGreaterThanOrEqual(0);
  expect(removed).toBeLessThan(
    calls.indexOf("sudo ip link add kdns-nightly type dummy"),
  );
});

test("on a macOS host the zone is left to kore dns install, so the night runs no sudo", () => {
  const { status, calls } = run(["test:live:a"]);
  expect(status).toBe(0);
  expect(calls.some((call) => call.startsWith("sudo"))).toBe(false);
});

test("a route systemd-resolved refuses fails the night before any local up, names the zone, the address and how to check, and the link is still removed", () => {
  const { status, stderr, calls } = run(
    ["test:live:a"],
    ["sudo resolvectl default-route kdns-nightly no"],
    linux,
  );
  expect(status).toBe(1);
  expect(stderr).toMatch(/failed: route the platform DNS zone kore\.internal/);
  expect(stderr).toMatch(
    /~kore\.internal to 127\.0\.0\.1:1053 on kdns-nightly \(198\.18\.53\.53\/32\); check that systemd-resolved runs \(resolvectl status\)/,
  );
  expect(calls.some((call) => call.startsWith("kore local up"))).toBe(false);
  expect(calls.at(-1)).toBe("sudo ip link del kdns-nightly");
});

test("the nightly route link name fits the kernel's 15-character interface limit", () => {
  const { calls } = run(["test:live:a"], [], linux);
  const add = calls.find((call) => call.startsWith("sudo ip link add")) ?? "";
  const name = /ip link add (\S+) type dummy/.exec(add)?.[1] ?? "";
  expect(name.length).toBeGreaterThan(0);
  expect(name.length).toBeLessThanOrEqual(15);
});
