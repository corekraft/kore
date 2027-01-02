import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";
import { expect, test, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { withEnvironmentLock } from "../runtime/index.js";
import { lanesProofCommand, lanesProofDown, lanesProofUp } from "./up.js";
import { lanesProofJdbcUrl } from "./up.js";

const commit = "3f9a1c2d4e5f60718293a4b5c6d7e8f901234567";
const root = "/work/kore";
const pause = async () => {};
const noLock = <T>(operation: () => Promise<T>) => operation();
const start = (runner: Runner) =>
  lanesProofUp({ root, runner, pause, withLock: noLock });
const recordingLock =
  (calls: string[]) =>
  async <T>(operation: () => Promise<T>): Promise<T> => {
    calls.push("host-lock:take");
    try {
      return await operation();
    } finally {
      calls.push("host-lock:release");
    }
  };
async function refusingLock<T>(_operation: () => Promise<T>): Promise<T> {
  throw new Error("lanes-proof up is already running");
}

const composeDir = `${root}/tools/kore/src/lanes-proof`;
const older = "8a1b2c3d4e5f60718293a4b5c6d7e8f901234567";

function fakeRunner(failing?: string, dirty = "", code = 7, containers = "") {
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
      [args.includes("--porcelain"), dirty],
      [command === "git", `${commit}\n`],
      [args.includes("images"), "kore-lanes-proof:old\n"],
      [args.includes("ps"), containers],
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

test("up starts clean, builds, starts the database, migrates, starts the GitHub mock, starts Lanes, checks its health, and returns the commit", async () => {
  const { runner, calls } = fakeRunner();
  expect(await start(runner)).toEqual({
    commit,
    image: `kore-lanes-proof:${commit}`,
    url: "http://127.0.0.1:18080/health",
  });
  const order = [
    "down --volumes",
    "jibDockerBuild",
    "up -d --wait db",
    "run --rm migrate",
    "up -d --wait github-mock",
    "up -d --wait lanes",
    "curl",
  ];
  const positions = order.map((text) => at(calls, text));
  expect(positions.every((position) => position >= 0)).toBe(true);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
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
    "lanes-proof up stopped at the health check: http://127.0.0.1:18080/health did not answer after 60 tries. Run `docker-cli-plugin-docker-compose -p lanes-proof -f",
  );
  expect(curls(waiting.calls)).toBe(60);
  const refused = fakeRunner("curl", "", 6);
  await expect(start(refused.runner)).rejects.toThrow(
    "lanes-proof up stopped at the health check",
  );
  expect(curls(refused.calls)).toBe(1);
});

test("up goes on when the project's containers are of this checkout and this commit", async () => {
  const own = `${composeDir}\tkore-lanes-proof:${commit}\n${composeDir}\tpostgres:18-alpine\n`;
  const { runner, calls } = fakeRunner(undefined, "", 7, own);
  await expect(start(runner)).resolves.toMatchObject({ commit });
  expect(at(calls, "jibDockerBuild")).toBeGreaterThan(-1);
});

test("up refuses when the project has containers from another checkout, names that checkout, and builds nothing", async () => {
  const other = "/work/other";
  const { runner, calls } = fakeRunner(
    undefined,
    "",
    7,
    `${other}/tools/kore/src/lanes-proof\tkore-lanes-proof:${commit}\n`,
  );
  await expect(start(runner)).rejects.toThrow(
    `lanes-proof has containers from another checkout at ${other}. Run \`kore lanes-proof down\` in that checkout, then run this command again.`,
  );
  expect(at(calls, "jibDockerBuild")).toBe(-1);
  expect(at(calls, "down --volumes")).toBe(-1);
});

test("up refuses when the project has containers of another commit, names that commit, and builds nothing", async () => {
  const { runner, calls } = fakeRunner(
    undefined,
    "",
    7,
    `${composeDir}\tkore-lanes-proof:${older}\n`,
  );
  await expect(start(runner)).rejects.toThrow(
    `lanes-proof has containers of commit ${older}, not ${commit}. Check out ${older} in this checkout, run \`kore lanes-proof down\`, then run this command again.`,
  );
  expect(at(calls, "jibDockerBuild")).toBe(-1);
});

test("down refuses when the project has containers of another commit, and removes nothing", async () => {
  const { runner, calls } = fakeRunner(
    undefined,
    "",
    7,
    `${composeDir}\tkore-lanes-proof:${older}\n`,
  );
  await expect(lanesProofDown({ root, runner })).rejects.toThrow(
    `lanes-proof has containers of commit ${older}, not ${commit}. Check out ${older} in this checkout, run \`kore lanes-proof down\`, then run this command again.`,
  );
  expect(at(calls, "down --volumes")).toBe(-1);
  expect(at(calls, "image rm")).toBe(-1);
});

test("up takes the host lock before its first step, and releases it after the health check", async () => {
  const { runner, calls } = fakeRunner();
  await lanesProofUp({ root, runner, pause, withLock: recordingLock(calls) });
  expect(calls[0]).toBe("host-lock:take");
  expect(calls.at(-1)).toBe("host-lock:release");
  expect(at(calls, "down --volumes")).toBeGreaterThan(0);
});

test("up releases the host lock when it refuses a checkout with changes", async () => {
  const { runner, calls } = fakeRunner(undefined, " M src/a.ts");
  await expect(
    lanesProofUp({ root, runner, pause, withLock: recordingLock(calls) }),
  ).rejects.toThrow("differ from HEAD");
  expect(calls.at(-1)).toBe("host-lock:release");
});

test("up is refused while another up holds the host lock, and runs no command", async () => {
  const { runner, calls } = fakeRunner();
  await expect(
    lanesProofUp({ root, runner, pause, withLock: refusingLock }),
  ).rejects.toThrow("lanes-proof up is already running");
  expect(calls).toEqual([]);
});

test("an up after a dead holder's lock proceeds, because the lock recovers a lock whose process is dead", async () => {
  const host = await mkdtemp(join(tmpdir(), "lanes-proof-host-"));
  try {
    await mkdir(join(host, ".kore", "locks"), { recursive: true });
    await writeFile(
      join(host, ".kore", "locks", "lanes-proof.lock"),
      JSON.stringify({
        pid: 424242,
        host: hostname(),
        token: "00000000-0000-4000-8000-000000000002",
        acquiredAt: new Date().toISOString(),
        cwd: host,
      }),
    );
    const { runner, calls } = fakeRunner();
    const withLock = <T>(operation: () => Promise<T>) =>
      withEnvironmentLock(host, "lanes-proof", operation, {
        isProcessAlive: () => false,
        onRecover: () => {},
      });
    await expect(
      lanesProofUp({ root, runner, pause, withLock }),
    ).resolves.toMatchObject({ commit });
    expect(at(calls, "jibDockerBuild")).toBeGreaterThan(-1);
  } finally {
    await rm(host, { recursive: true, force: true });
  }
});

test("up is refused while a live holder keeps the host lock, and builds nothing", async () => {
  const host = await mkdtemp(join(tmpdir(), "lanes-proof-host-"));
  try {
    await mkdir(join(host, ".kore", "locks"), { recursive: true });
    await writeFile(
      join(host, ".kore", "locks", "lanes-proof.lock"),
      JSON.stringify({
        pid: 424243,
        host: hostname(),
        token: "00000000-0000-4000-8000-000000000003",
        acquiredAt: new Date().toISOString(),
        cwd: host,
      }),
    );
    const { runner, calls } = fakeRunner();
    const withLock = <T>(operation: () => Promise<T>) =>
      withEnvironmentLock(host, "lanes-proof", operation, {
        isProcessAlive: () => true,
        onRecover: () => {},
      });
    await expect(
      lanesProofUp({ root, runner, pause, withLock }),
    ).rejects.toThrow(/lanes-proof/);
    expect(at(calls, "jibDockerBuild")).toBe(-1);
  } finally {
    await rm(host, { recursive: true, force: true });
  }
});

test("the Lanes datasource is the database that the migration fills", () => {
  const file = new URL("./compose.yaml", import.meta.url);
  const compose = readFileSync(file, "utf8");
  const host = /PGHOST: (\S+)/.exec(compose)?.[1];
  const database = /PGDATABASE: (\S+)/.exec(compose)?.[1];
  const expected = `jdbc:${"postgresql"}://${host}:5432/${database}`;
  expect(lanesProofJdbcUrl).toBe(expected);
});

test("up gives Lanes a fresh fake GitHub credential through the environment, and no command line carries it", async () => {
  const credentialOf = (runner: Runner) =>
    vi
      .mocked(runner.run)
      .mock.calls.find(([, args]) => args.includes("lanes"))?.[2]?.env
      ?.LANES_GITHUB ?? "";
  const first = fakeRunner();
  await start(first.runner);
  const second = fakeRunner();
  await start(second.runner);
  const credential = credentialOf(first.runner);
  expect(credential).toMatch(/^[0-9a-f]{48}$/);
  expect(credentialOf(second.runner)).not.toBe(credential);
  expect(first.calls.some((line) => line.includes(credential))).toBe(false);
});

test("Compose points Lanes at the GitHub mock, turns lanes-claims on for this run only, and pins the mock image by digest", () => {
  const compose = parse(
    readFileSync(new URL("./compose.yaml", import.meta.url), "utf8"),
  );
  expect(compose.services.lanes.environment.LANES_GITHUB_BASE_URL).toBe(
    "http://github-mock:8081",
  );
  expect(compose.services["github-mock"].image).toMatch(/@sha256:[0-9a-f]{64}$/);
  const mount = compose.services.lanes.configs.find(
    ({ target }: { target: string }) =>
      target === "/etc/kore/flags/flags.json",
  );
  expect(JSON.parse(compose.configs[mount.source].content)).toEqual({
    "lanes-claims": true,
  });
});

test("down removes the containers, network and volumes, then the images of the run", async () => {
  const { runner, calls } = fakeRunner();
  await lanesProofDown({ root, runner });
  expect(at(calls, "image rm kore-lanes-proof:old")).toBeGreaterThan(
    at(calls, "down --volumes --remove-orphans"),
  );
});

test("the command refuses an action it does not know, and names the two it has", async () => {
  const { runner, calls } = fakeRunner();
  await expect(
    lanesProofCommand({ action: "start", repository: { root }, runner }),
  ).rejects.toThrow(
    'No action named "start". Run `kore lanes-proof up` or `kore lanes-proof down`.',
  );
  expect(calls).toEqual([]);
});
