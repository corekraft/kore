import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  ctx,
  outside,
  run,
  useNightlySandbox,
} from "../../src/testing/index.js";

useNightlySandbox();

function kubectlStub(body: string): string {
  const path = join(ctx.dir, "kubectl.sh");
  writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 });
  return path;
}

const measuring = `case "$*" in
  *"get nodes"*) echo "k3d-kore-nightly-server-0 4" ;;
  *"get pods"*) printf 'kube-system coredns-1 700m\\ndefault web-0 200m,<none>\\ndefault web-1 300m\\n' ;;
esac`;

test("the CPU measurement runs between the clean local up and the status stage, lists each pod's CPU requests from high to low against the allocatable CPU, and writes the same report to the step summary", () => {
  const summary = outside("step-summary");
  const { status, stdout, stderr } = run(["test:live:a"], [], {
    KORE_NIGHTLY_KUBECTL: kubectlStub(measuring),
    GITHUB_STEP_SUMMARY: summary,
  });
  expect(status).toBe(0);
  const cleanUp = stderr.indexOf("== clean local up");
  const measure = stderr.indexOf("== measure CPU requests");
  const platformStatus = stderr.indexOf(
    "== platform status: every component ready",
  );
  expect(cleanUp).toBeGreaterThanOrEqual(0);
  expect(cleanUp).toBeLessThan(measure);
  expect(measure).toBeLessThan(platformStatus);
  expect(stdout).toMatch(/^nproc: /m);
  expect(stdout).toMatch(/^node k3d-kore-nightly-server-0 allocatable 4000m$/m);
  const pods = [...stdout.matchAll(/^(\d+m) (\S+) (\S+)$/gm)].map(
    (line) => `${line[1]} ${line[2]} ${line[3]}`,
  );
  expect(pods).toEqual([
    "700m kube-system coredns-1",
    "300m default web-1",
    "200m default web-0",
  ]);
  expect(stdout).toMatch(/^total requests: 1200m$/m);
  expect(stdout).toMatch(/^allocatable: 4000m$/m);
  expect(stdout).toMatch(/^percentage: 30\.0%$/m);
  expect(readFileSync(summary, "utf8")).toContain("total requests: 1200m");
});

test("a CPU measurement that cannot list the nodes says so, and never fails the night: the status stage still decides", () => {
  const { status, stdout, calls } = run(["test:live:a"], [], {
    KORE_NIGHTLY_KUBECTL: kubectlStub(`echo "the server could not be reached" >&2
exit 1`),
  });
  expect(status).toBe(0);
  expect(stdout).toMatch(
    /CPU measurement skipped: kubectl could not list the nodes of k3d-kore-nightly: the server could not be reached/,
  );
  expect(calls).toContain("kore platform status --environment nightly");
});

test("a failing status stage still fails the night after the CPU measurement, and the suites stay skipped", () => {
  const { status, stderr, calls } = run(
    ["test:live:a"],
    ["kore platform status *"],
    { KORE_NIGHTLY_KUBECTL: kubectlStub(measuring) },
  );
  expect(status).toBe(1);
  expect(stderr).toMatch(/failed: platform status: every component ready/);
  expect(calls.some((call) => call.startsWith("suite"))).toBe(false);
  expect(calls.at(-1)).toBe(
    "kore local down --environment nightly --prune --purge-data",
  );
});
