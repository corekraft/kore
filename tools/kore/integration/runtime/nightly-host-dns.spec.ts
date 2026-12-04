import { expect, test } from "vitest";
import { run, useNightlySandbox } from "../../src/testing/index.js";

useNightlySandbox();

test("on a Linux host the platform zone is routed to the cluster's DNS before the first local up, and the route is removed after cleanup", () => {
  const { status, calls } = run(["test:live:a"], [], {
    KORE_NIGHTLY_HOST_OS: "Linux",
  });
  expect(status).toBe(0);
  const route = [
    "sudo ip link add kdns-nightly type dummy",
    "sudo ip link set kdns-nightly up",
    "sudo resolvectl dns kdns-nightly 127.0.0.1:1053",
    "sudo resolvectl domain kdns-nightly ~kore.internal",
  ];
  const firstUp = calls.findIndex((call) => call.startsWith("kore local up"));
  const routed = route.map((call) => calls.indexOf(call));
  expect(routed.every((index) => index >= 0 && index < firstUp)).toBe(true);
  expect(calls.at(-1)).toBe("sudo ip link del kdns-nightly");
});

test("on a macOS host the zone is left to kore dns install, so the night runs no sudo", () => {
  const { status, calls } = run(["test:live:a"]);
  expect(status).toBe(0);
  expect(calls.some((call) => call.startsWith("sudo"))).toBe(false);
});

test("a zone that cannot be routed fails the night before any local up, naming the step", () => {
  const { status, stderr, calls } = run(
    ["test:live:a"],
    ["sudo resolvectl dns kdns-nightly 127.0.0.1:1053"],
    { KORE_NIGHTLY_HOST_OS: "Linux" },
  );
  expect(status).toBe(1);
  expect(stderr).toMatch(/failed: route the platform DNS zone kore\.internal/);
  expect(calls.some((call) => call.startsWith("kore local up"))).toBe(false);
  expect(calls.at(-1)).toBe("sudo ip link del kdns-nightly");
});

test("a DNS route link left by an earlier run is removed before the new one is added, so a rerun converges", () => {
  const { status, calls } = run(["test:live:a"], [], {
    KORE_NIGHTLY_HOST_OS: "Linux",
  });
  expect(status).toBe(0);
  const removed = calls.indexOf("sudo ip link del kdns-nightly");
  expect(removed).toBeGreaterThanOrEqual(0);
  expect(removed).toBeLessThan(
    calls.indexOf("sudo ip link add kdns-nightly type dummy"),
  );
});

test("a route systemd-resolved refuses names the zone, the address and how to check the resolver", () => {
  const { status, stderr } = run(
    ["test:live:a"],
    ["sudo resolvectl domain kdns-nightly ~kore.internal"],
    { KORE_NIGHTLY_HOST_OS: "Linux" },
  );
  expect(status).toBe(1);
  expect(stderr).toMatch(
    /~kore\.internal to 127\.0\.0\.1:1053 on kdns-nightly; check that systemd-resolved runs \(resolvectl status\)/,
  );
});

test("the DNS route link name fits the kernel's 15-character interface limit for any environment name", () => {
  const { status, calls } = run(["test:live:a"], [], {
    KORE_NIGHTLY_HOST_OS: "Linux",
  });
  expect(status).toBe(0);
  const add = calls.find((call) => call.startsWith("sudo ip link add")) ?? "";
  const name = /ip link add (\S+) type dummy/.exec(add)?.[1] ?? "";
  expect(name.length).toBeGreaterThan(0);
  expect(name.length).toBeLessThanOrEqual(15);
});
