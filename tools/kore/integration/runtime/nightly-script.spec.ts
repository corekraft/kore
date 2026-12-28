import { spawnSync } from "node:child_process";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  ctx,
  fakes,
  hasGnuTimeout,
  outside,
  run,
  useNightlySandbox,
} from "../../src/testing/index.js";

useNightlySandbox();

test("the scratch overlay turns undercurrent-delivery off, because the local overlay pairs it on with suborg-tenancy off, which the platform up check refuses, and the local overlay keeps it on", () => {
  fakes();
  const snapshot = join(ctx.dir, "snapshot-kore.sh");
  writeFileSync(
    snapshot,
    `#!/usr/bin/env bash
cp "${ctx.repo}/infra/environments/nightly/environment.yaml" "${outside("overlay-environment")}"
exec "${join(ctx.dir, "fake.sh")}" "$@"
`,
    { mode: 0o755 },
  );
  const { status } = run(["test:live:a"], [], {
    KORE_NIGHTLY_KORE: `${snapshot} kore`,
  });
  expect(status).toBe(0);
  const scratch = readFileSync(outside("overlay-environment"), "utf8");
  expect(scratch).toContain('"undercurrent-delivery": false');
  expect(scratch).not.toContain('"undercurrent-delivery": true');
  const local = readFileSync(
    join(ctx.repo, "infra/environments/local/environment.yaml"),
    "utf8",
  );
  expect(local).toContain('"undercurrent-delivery": true');
});

test("the cluster stays up while the suites run, and cleanup runs last", () => {
  const { status, calls } = run(["test:live:a", "test:live:b"]);
  expect(status).toBe(0);
  expect(calls).toEqual([
    expect.stringMatching(
      /^kore local fetch-lock --output \S+\/platform-charts\.lock\.json --newest-on-main$/,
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

test("each live suite gets the chart lock and the template lock that local up installed from, as environment variables", () => {
  const suiteEnv = join(ctx.dir, "suite-env.sh");
  writeFileSync(
    suiteEnv,
    `#!/usr/bin/env bash
printf '%s\\n%s\\n' "$KORE_PLATFORM_CHART_LOCK" "$KORE_PLATFORM_TEMPLATE_LOCK" >"${outside("suite-locks")}"
`,
    { mode: 0o755 },
  );
  const { status, calls } = run(["test:live:a"], [], {
    KORE_NIGHTLY_SUITE_CMD: suiteEnv,
  });
  expect(status).toBe(0);
  const up = calls.find((call) => call.startsWith("kore local up")) ?? "";
  const chartLock = /--platform-chart-lock (\S+)/.exec(up)?.[1];
  const templateLock = /--platform-template-lock (\S+)/.exec(up)?.[1];
  expect(readFileSync(outside("suite-locks"), "utf8").split("\n")).toEqual([
    chartLock,
    templateLock,
    "",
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

test("the Argo CD registry trust Helm proof is skipped: it needs a throwaway cluster named by KORE_TRUST_PROOF_CONTEXT, which the night never creates", () => {
  const { status, stderr, calls } = run([
    "test:live:a",
    "test:live:argocd-registry-trust",
  ]);
  expect(status).toBe(0);
  expect(calls.filter((call) => call.startsWith("suite"))).toEqual([
    "suite test:live:a",
  ]);
  expect(stderr).toMatch(/^skipped: test:live:argocd-registry-trust$/m);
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
