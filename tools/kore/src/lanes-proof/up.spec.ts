import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { lanesProofCommand, lanesProofDown, lanesProofUp } from "./up.js";
import { lanesProofJdbcUrl } from "./up.js";

const commit = "3f9a1c2d4e5f60718293a4b5c6d7e8f901234567";
const root = "/work/kore";
const pause = async () => {};
const noBuildLock = <T>(operation: () => Promise<T>) => operation();
const start = (runner: Runner) =>
  lanesProofUp({ root, runner, pause, withBuildLock: noBuildLock });
const recordingBuildLock =
  (calls: string[]) =>
  async <T>(operation: () => Promise<T>): Promise<T> => {
    calls.push("build-lock:take");
    try {
      return await operation();
    } finally {
      calls.push("build-lock:release");
    }
  };
const runName = "lanes-proof-3f9a1c2d4e5f-a1b2c3";
const compose = "docker-cli-plugin-docker-compose";
const composeDir = `${root}/tools/kore/src/lanes-proof`;
const publishedPort = "127.0.0.1:49153\n";

function fakeRunner(
  failing?: string,
  dirty = "",
  code = 7,
  published = publishedPort,
  later: { head?: string; status?: string } = {},
) {
  const calls: string[] = [];
  const run = async (
    command: string,
    args: readonly string[],
  ): Promise<RunResult> => {
    const line = [command, ...args].join(" ");
    calls.push(line);
    if (failing !== undefined && line.includes(failing)) {
      throw Object.assign(new Error(`${line} failed (${code})`), {
        result: { code },
      });
    }
    const answers: [boolean, string][] = [
      [
        args.includes("--porcelain"),
        later.status !== undefined &&
        calls.filter((call) => call.endsWith("status --porcelain")).length > 1
          ? later.status
          : dirty,
      ],
      [
        command === "git",
        later.head !== undefined &&
        calls.filter((call) => call.endsWith("rev-parse HEAD")).length > 1
          ? `${later.head}\n`
          : `${commit}\n`,
      ],
      [args.includes("port"), published],
    ];
    const stdout = answers.find(([match]) => match)?.[1] ?? "";
    return { stdout, stderr: "", code: 0 };
  };
  return { runner: { run: vi.fn(run) } as Runner, calls };
}

const at = (calls: string[], text: string) =>
  calls.findIndex((line) => line.includes(text));
const curls = (calls: string[]) =>
  calls.filter((line) => line.includes("curl")).length;

test("up starts one run, builds, starts the database, migrates, starts Lanes, reads the port Docker chose, checks that address, and returns the run", async () => {
  const { runner, calls } = fakeRunner();
  const started = await start(runner);
  expect(started).toEqual({
    run: expect.stringMatching(/^lanes-proof-3f9a1c2d4e5f-[0-9a-f]{6}$/),
    commit,
    image: `kore-lanes-proof:${commit}`,
    url: "http://127.0.0.1:49153/health",
  });
  const order = [
    "jibDockerBuild",
    "up -d --wait db",
    "run --rm migrate",
    "up -d --wait lanes",
    "port lanes 8080",
    "curl",
  ];
  const positions = order.map((text) => at(calls, text));
  expect(positions.every((position) => position >= 0)).toBe(true);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
  const composeCalls = calls.filter((line) => line.includes(compose));
  expect(
    composeCalls.every((line) => line.includes(` -p ${started.run} `)),
  ).toBe(true);
});

test("up holds the build lock around the image build only, so runs build one at a time", async () => {
  const { runner, calls } = fakeRunner();
  await lanesProofUp({
    root,
    runner,
    pause,
    withBuildLock: recordingBuildLock(calls),
  });
  const take = at(calls, "build-lock:take");
  const build = at(calls, "jibDockerBuild");
  const release = at(calls, "build-lock:release");
  expect(take).toBeLessThan(build);
  expect(build).toBeLessThan(release);
  expect(release).toBeLessThan(at(calls, "up -d --wait db"));
});

test("up names its run, and the command that stops it, before the first Compose step", async () => {
  const { runner, calls } = fakeRunner();
  const started = await lanesProofUp({
    root,
    runner,
    pause,
    withBuildLock: noBuildLock,
    announce: (line) => calls.push(`announce:${line}`),
  });
  const announced = at(calls, "announce:");
  expect(announced).toBeGreaterThan(-1);
  expect(announced).toBeLessThan(at(calls, "jibDockerBuild"));
  expect(calls[announced]).toContain(`kore lanes-proof down ${started.run}`);
});

test("up waits for a build lock that another run holds, and builds after it is released", async () => {
  const checkout = await mkdtemp(join(tmpdir(), "lanes-proof-checkout-"));
  const lock = join(checkout, ".kore", "locks", "lanes-proof-build.lock");
  const { runner, calls } = fakeRunner();
  const release = setTimeout(() => {
    calls.push("held-lock:released");
    void rm(lock, { force: true });
  }, 200);
  try {
    await mkdir(join(checkout, ".kore", "locks"), { recursive: true });
    await writeFile(
      lock,
      JSON.stringify({
        pid: process.pid,
        host: hostname(),
        token: "00000000-0000-4000-8000-000000000004",
        acquiredAt: new Date().toISOString(),
        cwd: checkout,
      }),
    );
    await lanesProofUp({ root: checkout, runner, pause });
    expect(at(calls, "held-lock:released")).toBeGreaterThan(-1);
    expect(at(calls, "held-lock:released")).toBeLessThan(
      at(calls, "jibDockerBuild"),
    );
  } finally {
    clearTimeout(release);
    await rm(checkout, { recursive: true, force: true });
  }
});

test("up refuses a checkout whose HEAD moved while it waited for the build lock, and builds nothing", async () => {
  const moved = "8a1b2c3d4e5f60718293a4b5c6d7e8f901234567";
  const { runner, calls } = fakeRunner(undefined, "", 7, publishedPort, {
    head: moved,
  });
  await expect(start(runner)).rejects.toThrow(
    `lanes-proof up stopped at the image build: HEAD is ${moved}, not ${commit}, because the checkout changed while up waited for the build lock. Check out ${commit}, or run \`kore lanes-proof up\` again.`,
  );
  expect(at(calls, "jibDockerBuild")).toBe(-1);
});

test("up refuses a checkout that gained an edit while it waited for the build lock, and builds nothing", async () => {
  const { runner, calls } = fakeRunner(undefined, "", 7, publishedPort, {
    status: " M src/a.ts",
  });
  await expect(start(runner)).rejects.toThrow(
    "lanes-proof up stopped at the image build: the checkout has changes made while up waited for the build lock: M src/a.ts. Commit or undo them, then run `kore lanes-proof up` again.",
  );
  expect(at(calls, "jibDockerBuild")).toBe(-1);
});

test("up stops before Lanes starts when the migration fails, and names the step", async () => {
  const { runner, calls } = fakeRunner("run --rm migrate");
  await expect(start(runner)).rejects.toThrow(
    "lanes-proof up stopped at the migration: docker-cli-plugin-docker-compose",
  );
  expect(at(calls, "up -d --wait lanes")).toBe(-1);
});

test("up refuses a checkout with changes, names the files and builds nothing", async () => {
  const { runner, calls } = fakeRunner(undefined, " M src/a.ts\n?? b.txt");
  await expect(start(runner)).rejects.toThrow(
    "M src/a.ts, ?? b.txt differ from HEAD. Commit them, then run `kore lanes-proof up` again.",
  );
  expect(at(calls, "jibDockerBuild")).toBe(-1);
});

test("up retries a health check that Lanes is not ready for, then stops at once on any other curl error", async () => {
  const waiting = fakeRunner("curl");
  await expect(start(waiting.runner)).rejects.toThrow(
    "lanes-proof up stopped at the health check: http://127.0.0.1:49153/health did not answer after 60 tries.",
  );
  expect(curls(waiting.calls)).toBe(60);
  const refused = fakeRunner("curl", "", 6);
  await expect(start(refused.runner)).rejects.toThrow(
    "lanes-proof up stopped at the health check",
  );
  expect(curls(refused.calls)).toBe(1);
});

test("up runs beside the runs of the same commit, and stops none of them", async () => {
  const { runner, calls } = fakeRunner();
  const first = await start(runner);
  const second = await start(runner);
  expect(second.run).not.toEqual(first.run);
  expect(calls.some((line) => line.includes(" down "))).toBe(false);
});

test("up stops when Compose prints no port for Lanes, and names the command that shows the ports", async () => {
  const { runner, calls } = fakeRunner(undefined, "", 7, "\n");
  await expect(start(runner)).rejects.toThrow(
    'lanes-proof up stopped at the Lanes address: Compose printed "" for the port of lanes.',
  );
  expect(at(calls, "curl")).toBe(-1);
});

test("down stops only the run it names, and removes no image", async () => {
  const { runner, calls } = fakeRunner();
  await lanesProofDown({ root, runner }, runName);
  expect(calls).toEqual([
    `${compose} -p ${runName} -f ${composeDir}/compose.yaml down --volumes --remove-orphans`,
  ]);
});

test("down refuses a name that is not a run name, and stops nothing", async () => {
  const { runner, calls } = fakeRunner();
  await expect(lanesProofDown({ root, runner }, "lanes-proof")).rejects.toThrow(
    'No run named "lanes-proof". A run name is printed by `kore lanes-proof up`, and it starts with lanes-proof-. Run `kore lanes-proof down <run name>` with that name.',
  );
  expect(calls).toEqual([]);
});

test("the Lanes datasource is the database that the migration fills", () => {
  const file = new URL("./compose.yaml", import.meta.url);
  const text = readFileSync(file, "utf8");
  const host = /PGHOST: (\S+)/.exec(text)?.[1];
  const database = /PGDATABASE: (\S+)/.exec(text)?.[1];
  const expected = `jdbc:${"postgresql"}://${host}:5432/${database}`;
  expect(lanesProofJdbcUrl).toBe(expected);
});

test("the command takes the run name after down, and stops that run", async () => {
  const { runner, calls } = fakeRunner();
  await lanesProofCommand({
    action: "down",
    parsed: { positional: [runName] },
    repository: { root },
    runner,
  });
  expect(at(calls, `-p ${runName} `)).toBeGreaterThan(-1);
});

test("the command refuses an action it does not know, and names the two it has", async () => {
  const { runner, calls } = fakeRunner();
  await expect(
    lanesProofCommand({
      action: "start",
      parsed: { positional: [] },
      repository: { root },
      runner,
    }),
  ).rejects.toThrow(
    'No action named "start". Run `kore lanes-proof up` or `kore lanes-proof down <run name>`.',
  );
  expect(calls).toEqual([]);
});
