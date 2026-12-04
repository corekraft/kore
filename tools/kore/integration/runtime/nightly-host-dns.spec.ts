import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { ctx, run, useNightlySandbox } from "../../src/testing/index.js";

useNightlySandbox();

const dropIn = "/etc/systemd/resolved.conf.d/kore-nightly.conf";

function linuxSudo(failOn = ""): Record<string, string> {
  const sudo = join(ctx.dir, "sudo.sh");
  writeFileSync(
    sudo,
    `#!/usr/bin/env bash
echo "sudo $*" >> "${join(ctx.dir, "log")}"
[ "$1" = tee ] && cat > "${join(ctx.dir, "outside", "drop-in")}"
[ -n "${failOn}" ] && [ "sudo $*" = "${failOn}" ] && exit 1
exit 0
`,
  );
  chmodSync(sudo, 0o755);
  return { KORE_NIGHTLY_HOST_OS: "Linux", KORE_NIGHTLY_SUDO: sudo };
}

test("on a Linux host a resolved drop-in sends only the platform zone to the cluster's DNS before the first local up", () => {
  const { status, calls } = run(["test:live:a"], [], linuxSudo());
  expect(status).toBe(0);
  expect(readFileSync(join(ctx.dir, "outside", "drop-in"), "utf8")).toBe(
    "[Resolve]\nDNS=127.0.0.1:1053\nDomains=~kore.internal\n",
  );
  const firstUp = calls.findIndex((call) => call.startsWith("kore local up"));
  const route = [
    "sudo mkdir -p /etc/systemd/resolved.conf.d",
    `sudo tee ${dropIn}`,
    "sudo systemctl restart systemd-resolved",
  ].map((call) => calls.indexOf(call));
  expect(route.every((index) => index >= 0 && index < firstUp)).toBe(true);
  expect(route).toEqual([...route].sort((a, b) => a - b));
});

test("cleanup removes the drop-in and restarts the resolver after the profile is purged", () => {
  const { status, calls } = run(["test:live:a"], [], linuxSudo());
  expect(status).toBe(0);
  expect(calls.slice(-3)).toEqual([
    "kore local down --environment nightly --prune --purge-data",
    `sudo rm -f ${dropIn}`,
    "sudo systemctl restart systemd-resolved",
  ]);
});

test("on a macOS host the zone is left to kore dns install, so the night runs no sudo", () => {
  const { status, calls } = run(["test:live:a"]);
  expect(status).toBe(0);
  expect(calls.some((call) => call.startsWith("sudo"))).toBe(false);
});

test("a resolver that does not restart fails the night before any local up, names the zone and how to check, and the drop-in is still removed", () => {
  const { status, stderr, calls } = run(
    ["test:live:a"],
    [],
    linuxSudo("sudo systemctl restart systemd-resolved"),
  );
  expect(status).toBe(1);
  expect(stderr).toMatch(/failed: route the platform DNS zone kore\.internal/);
  expect(stderr).toMatch(
    /check that systemd-resolved runs \(resolvectl status\)/,
  );
  expect(calls.some((call) => call.startsWith("kore local up"))).toBe(false);
  expect(calls).toContain(`sudo rm -f ${dropIn}`);
});
