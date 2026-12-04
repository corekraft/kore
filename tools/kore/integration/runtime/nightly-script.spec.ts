import { spawnSync } from "node:child_process";
import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  ctx,
  fakes,
  hasGnuTimeout,
  run,
  useNightlySandbox,
} from "../../src/testing/index.js";

useNightlySandbox();

test("the cluster stays up while the suites run, and cleanup runs last", () => {
  const { status, calls } = run(["test:live:a", "test:live:b"]);
  expect(status).toBe(0);
  expect(calls).toEqual([
    expect.stringMatching(
      /^kore local fetch-lock --output \S+\/platform-charts\.lock\.json$/,
    ),
    expect.stringMatching(
      /^gh release download --pattern template-images\.lock\.json --dir \S+$/,
    ),
    "kore local down --environment nightly --prune --purge-data",
    expect.stringMatching(/^kore local up --environment nightly /),
    "kore platform status --environment nightly",
    expect.stringMatching(/^kore local up --environment nightly /),
    "suite test:live:a",
    "suite test:live:b",
    "kore local down --environment nightly --prune --purge-data",
  ]);
});

test("each local up installs from the main chart lock of the checked-out commit and the released template lock it fetched", () => {
  const { status, calls } = run(["test:live:a"]);
  expect(status).toBe(0);
  const chartLock = /--output (\S+)/.exec(
    calls.find((call) => call.startsWith("kore local fetch-lock")) ?? "",
  )?.[1];
  const templateDir = /--dir (\S+)/.exec(
    calls.find((call) => call.startsWith("gh release download")) ?? "",
  )?.[1];
  const ups = calls.filter((call) => call.startsWith("kore local up"));
  expect(ups).toEqual([
    `kore local up --environment nightly --platform-chart-lock ${chartLock} --platform-template-lock ${templateDir}/template-images.lock.json`,
    `kore local up --environment nightly --platform-chart-lock ${chartLock} --platform-template-lock ${templateDir}/template-images.lock.json`,
  ]);
});

test("a lock that cannot be fetched fails the night before any local up, naming the lock, and cleanup still runs", () => {
  const { status, stderr, calls } = run(["test:live:a"], [], {
    KORE_NIGHTLY_GH: "false",
  });
  expect(status).toBe(1);
  expect(stderr).toMatch(/failed: fetch the released template lock/);
  expect(calls.some((call) => call.startsWith("kore local up"))).toBe(false);
  expect(calls.some((call) => call.startsWith("suite"))).toBe(false);
  expect(calls.at(-1)).toBe(
    "kore local down --environment nightly --prune --purge-data",
  );
});

test("the lifecycle suite runs last, whatever order discovery gives, so it never tears the cluster down under the others", () => {
  const { status, calls } = run([
    "test:live:lifecycle",
    "test:live:a",
    "test:live:b",
  ]);
  expect(status).toBe(0);
  const suites = calls.filter((call) => call.startsWith("suite"));
  expect(suites).toEqual([
    "suite test:live:a",
    "suite test:live:b",
    "suite test:live:lifecycle",
  ]);
  expect(calls.at(-1)).toBe(
    "kore local down --environment nightly --prune --purge-data",
  );
});

test("the signer suite runs after every other suite but lifecycle, because its key swap leaves the reference image signed with a key no longer trusted", () => {
  const { status, calls } = run([
    "test:live:signer",
    "test:live:a",
    "test:live:lifecycle",
    "test:live:b",
  ]);
  expect(status).toBe(0);
  expect(calls.filter((call) => call.startsWith("suite"))).toEqual([
    "suite test:live:a",
    "suite test:live:b",
    "suite test:live:signer",
    "suite test:live:lifecycle",
  ]);
});

test("the bare test:live task is not a nightly suite, because it runs the unit suite", () => {
  const { status, calls } = run(["test:live", "test:live:a"]);
  expect(status).toBe(0);
  expect(calls.filter((call) => call.startsWith("suite"))).toEqual([
    "suite test:live:a",
  ]);
});

test("a night whose only suite is the bare task still fails as finding none", () => {
  const { status, stderr, calls } = run(["test:live"]);
  expect(status).toBe(1);
  expect(stderr).toMatch(/found no test:live suites/);
  expect(calls.some((call) => call.startsWith("suite"))).toBe(false);
});

test("a failing suite never hides the ones after it, is named, and cleanup still runs last", () => {
  const { status, stderr, calls } = run(
    ["test:live:a", "test:live:b"],
    ["suite test:live:a"],
  );
  expect(status).toBe(1);
  expect(stderr).toMatch(/failed: .*test:live:a/);
  expect(calls.at(-2)).toBe("suite test:live:b");
  expect(calls.at(-1)).toBe(
    "kore local down --environment nightly --prune --purge-data",
  );
});

test("when local up fails the suites are skipped, and cleanup still runs", () => {
  const { status, stderr, calls } = run(
    ["test:live:a"],
    ["kore local up --environment nightly *"],
  );
  expect(status).toBe(1);
  expect(calls.some((call) => call.startsWith("suite"))).toBe(false);
  expect(stderr).toMatch(/skipping the suites/);
  expect(calls.at(-1)).toBe(
    "kore local down --environment nightly --prune --purge-data",
  );
});

test.skipIf(!hasGnuTimeout)(
  "a hung stage is stopped by timeout and named as timed out",
  () => {
    const { fake } = fakes();
    const hang = join(ctx.dir, "hang.sh");
    writeFileSync(
      hang,
      `#!/usr/bin/env bash
case "$*" in "suite test:live:slow") exec sleep 30 ;; esac
exec "${fake}" "$@"
`,
    );
    chmodSync(hang, 0o755);
    const { status, stderr } = run(["test:live:slow"], [], {
      KORE_NIGHTLY_SUITE_CMD: `${hang} suite`,
      KORE_NIGHTLY_STAGE_TIMEOUT: "1s",
      KORE_NIGHTLY_KILL_AFTER: "1s",
      PATH: process.env["PATH"] ?? "",
    });
    expect(status).toBe(1);
    expect(stderr).toMatch(/test:live:slow \(timed out\)/);
  },
);

test("a night that finds no suites fails instead of passing green, and cleanup still runs", () => {
  const { status, stderr, calls } = run([]);
  expect(status).toBe(1);
  expect(stderr).toMatch(/found no test:live suites/);
  expect(calls.some((call) => call.startsWith("suite"))).toBe(false);
  expect(calls.at(-1)).toBe(
    "kore local down --environment nightly --prune --purge-data",
  );
});

test("a failing suite discovery fails the night and names the cause", () => {
  const { status, stderr } = run([], [], {
    KORE_NIGHTLY_SUITES: undefined,
    KORE_NIGHTLY_DISCOVER_CMD: "echo boom >&2; exit 3",
  });
  expect(status).toBe(1);
  expect(stderr).toMatch(/suite discovery failed/);
});

test("it refuses to run without GNU timeout and says how to get it", () => {
  const { status, stderr } = run(["x"], [], { PATH: ctx.dir });
  expect(status).toBe(2);
  expect(stderr).toMatch(/GNU timeout.*coreutils/s);
});

test("it does nothing unless KORE_RUN_NIGHTLY=1", () => {
  const result = spawnSync("/bin/bash", [ctx.script], {
    encoding: "utf8",
    env: { PATH: process.env["PATH"] ?? "" },
  });
  expect(result.status).toBe(0);
  expect(result.stderr).toMatch(/skipped/);
});

test("a measurement-only suite is skipped, named in the summary, and never run, while every other suite runs", () => {
  const { status, stderr, calls } = run([
    "test:live:a",
    "test:live:footprint",
    "test:live:b",
  ]);
  expect(status).toBe(0);
  expect(calls.filter((call) => call.startsWith("suite"))).toEqual([
    "suite test:live:a",
    "suite test:live:b",
  ]);
  expect(stderr).toMatch(/^skipped: test:live:footprint$/m);
});

test("the golden-path load suite is skipped like the footprint one: it scales a delivered service the night does not deliver", () => {
  const { status, stderr, calls } = run([
    "test:live:a",
    "test:live:golden-path-load",
  ]);
  expect(status).toBe(0);
  expect(calls.filter((call) => call.startsWith("suite"))).toEqual([
    "suite test:live:a",
  ]);
  expect(stderr).toMatch(/^skipped: test:live:golden-path-load$/m);
});

test("the golden-path rollout drill is skipped like the load one: it rolls a delivered service and the shared proxy, which the night does not deliver", () => {
  const { status, stderr, calls } = run([
    "test:live:a",
    "test:live:golden-path-rollout",
  ]);
  expect(status).toBe(0);
  expect(calls.filter((call) => call.startsWith("suite"))).toEqual([
    "suite test:live:a",
  ]);
  expect(stderr).toMatch(/^skipped: test:live:golden-path-rollout$/m);
});

test("the golden-path k3s restart drill is skipped: it restarts k3s on kore-vps, which the night never does", () => {
  const { status, stderr, calls } = run([
    "test:live:a",
    "test:live:golden-path-k3s-restart",
  ]);
  expect(status).toBe(0);
  expect(calls.filter((call) => call.startsWith("suite"))).toEqual([
    "suite test:live:a",
  ]);
  expect(stderr).toMatch(/^skipped: test:live:golden-path-k3s-restart$/m);
});

test("a night with no excluded suite reports nothing as skipped", () => {
  const { status, stderr } = run(["test:live:a"]);
  expect(status).toBe(0);
  expect(stderr).not.toMatch(/skipped: test:live/);
});

test("a night whose only suite is a measurement suite fails as finding none", () => {
  const { status, stderr, calls } = run(["test:live:footprint"]);
  expect(status).toBe(1);
  expect(stderr).toMatch(/found no test:live suites/);
  expect(calls.some((call) => call.startsWith("suite"))).toBe(false);
});

test("on a Linux host the platform zone is routed to the cluster's DNS before the first local up, and the route is removed after cleanup", () => {
  const { status, calls } = run(["test:live:a"], [], {
    KORE_NIGHTLY_HOST_OS: "Linux",
  });
  expect(status).toBe(0);
  const route = [
    "sudo ip link add kore-nightly-dns type dummy",
    "sudo ip link set kore-nightly-dns up",
    "sudo resolvectl dns kore-nightly-dns 127.0.0.1:1053",
    "sudo resolvectl domain kore-nightly-dns ~kore.internal",
  ];
  const firstUp = calls.findIndex((call) => call.startsWith("kore local up"));
  const routed = route.map((call) => calls.indexOf(call));
  expect(routed.every((index) => index >= 0 && index < firstUp)).toBe(true);
  expect(calls.at(-1)).toBe("sudo ip link del kore-nightly-dns");
});

test("on a macOS host the zone is left to kore dns install, so the night runs no sudo", () => {
  const { status, calls } = run(["test:live:a"]);
  expect(status).toBe(0);
  expect(calls.some((call) => call.startsWith("sudo"))).toBe(false);
});

test("a zone that cannot be routed fails the night before any local up, naming the step", () => {
  const { status, stderr, calls } = run(
    ["test:live:a"],
    ["sudo resolvectl dns kore-nightly-dns 127.0.0.1:1053"],
    { KORE_NIGHTLY_HOST_OS: "Linux" },
  );
  expect(status).toBe(1);
  expect(stderr).toMatch(/failed: route the platform DNS zone kore\.internal/);
  expect(calls.some((call) => call.startsWith("kore local up"))).toBe(false);
  expect(calls.at(-1)).toBe("sudo ip link del kore-nightly-dns");
});

test("a DNS route link left by an earlier run is removed before the new one is added, so a rerun converges", () => {
  const { status, calls } = run(["test:live:a"], [], {
    KORE_NIGHTLY_HOST_OS: "Linux",
  });
  expect(status).toBe(0);
  const removed = calls.indexOf("sudo ip link del kore-nightly-dns");
  expect(removed).toBeGreaterThanOrEqual(0);
  expect(removed).toBeLessThan(
    calls.indexOf("sudo ip link add kore-nightly-dns type dummy"),
  );
});

test("a route systemd-resolved refuses names the zone, the address and how to check the resolver", () => {
  const { status, stderr } = run(
    ["test:live:a"],
    ["sudo resolvectl domain kore-nightly-dns ~kore.internal"],
    { KORE_NIGHTLY_HOST_OS: "Linux" },
  );
  expect(status).toBe(1);
  expect(stderr).toMatch(
    /~kore\.internal to 127\.0\.0\.1:1053 on kore-nightly-dns; check that systemd-resolved runs \(resolvectl status\)/,
  );
});
