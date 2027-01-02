import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { withEnvironmentLock } from "../runtime/index.js";
import { lanesProofCommand, lanesProofDown, lanesProofToken, lanesProofUp, lanesProofJdbcUrl } from "./up.js";

const commit = "3f9a1c2d4e5f60718293a4b5c6d7e8f901234567";
const root = "/work/kore";
const pause = async () => {};
const noLock = <T>(operation: () => Promise<T>) => operation();
const start = (runner: Runner) => lanesProofUp({ root, runner, pause, withLock: noLock });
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
const jarHash = "a".repeat(64);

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
      [command === "docker" && args.includes("sha256sum"), `${jarHash}  /app/app.jar\n${jarHash}  /built/app.jar\n`],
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

test("up starts clean, builds, starts the database, migrates, starts Lanes, checks its health, and returns the commit", async () => {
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
    "up -d --wait identity",
    "up -d --wait github",
    "run --rm migrate",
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

test("up with an example runs the example step after the migration", async () => {
  const { runner, calls } = fakeRunner();
  await lanesProofUp({ root, runner, pause, withLock: noLock, example: [{ kind: "goal-created", body: {} }] });
  expect(at(calls, "exec -T db psql")).toBeGreaterThan(at(calls, "run --rm migrate"));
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

test("down removes the containers, network and volumes, then the images of the run", async () => {
  const { runner, calls } = fakeRunner();
  await lanesProofDown({ root, runner });
  expect(at(calls, "image rm kore-lanes-proof:old")).toBeGreaterThan(
    at(calls, "down --volumes --remove-orphans"),
  );
});

test("the command refuses an action it does not know, and names the actions it has", async () => {
  const { runner, calls } = fakeRunner();
  await expect(
    lanesProofCommand({ action: "start", repository: { root }, runner }),
  ).rejects.toThrow(
    'No action named "start". Run `kore lanes-proof up`, `kore lanes-proof down`, `kore lanes-proof token` or `kore lanes-proof record --calls <json list>`.',
  );
  expect(calls).toEqual([]);
});

const runnerAnswering = (stdout: string, calls: string[] = []) =>
  ({ run: vi.fn(async (command: string, args: readonly string[]) => { calls.push([command, ...args].join(" ")); return { stdout, stderr: "", code: 0 }; }) }) as Runner;
const runnerFailing = (code: number, stdout = "") =>
  ({ run: vi.fn(async () => { throw Object.assign(new Error(`curl failed (${code})`), { result: { code, stdout } }); }) }) as Runner;

test("token asks the identity mock for the scopes and user, and prints that token alone", async () => {
  const calls: string[] = [];
  const runner = runnerAnswering("header.payload.signature\n", calls);
  expect(await lanesProofToken({ runner, scopes: "read write", user: "inside-user" })).toBe(
    "header.payload.signature",
  );
  expect(calls).toEqual([
    "curl --fail-with-body --silent --show-error --max-time 2 http://127.0.0.1:18081/token?scope=read+write&user=inside-user",
  ]);
});

test("token refuses a call with no scopes, and names the command that gives one", async () => {
  await expect(lanesProofToken({ runner: runnerAnswering(""), scopes: undefined })).rejects.toThrow(
    "No scopes were given. Run `kore lanes-proof token --scopes read` to get a token that holds the scope read.",
  );
});

test("token names kore lanes-proof up when the identity mock does not answer", async () => {
  await expect(lanesProofToken({ runner: runnerFailing(7), scopes: "read" })).rejects.toThrow(
    "The identity mock did not answer at http://127.0.0.1:18081: curl failed (7). Run `kore lanes-proof up` first, then run this command again.",
  );
});

test("token passes on the identity mock's own refusal, which names the scope to send", async () => {
  const refusal = "No scope was given. Send the query scope=read.\n";
  await expect(lanesProofToken({ runner: runnerFailing(22, refusal), scopes: "," })).rejects.toThrow(
    "No scope was given. Send the query scope=read.",
  );
});

test("the token action prints the token and a newline, for the scopes and user it was given", async () => {
  const calls: string[] = [];
  const flags = new Map<string, string | boolean>([["scopes", "read"], ["user", "inside-user"]]);
  const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  try {
    const runner = runnerAnswering("header.payload.signature\n", calls);
    expect(await lanesProofCommand({ action: "token", repository: { root }, runner, parsed: { positional: [], flags } })).toBe(0);
    expect(write).toHaveBeenCalledWith("header.payload.signature\n");
    expect(calls[0]).toContain("scope=read&user=inside-user");
  } finally {
    write.mockRestore();
  }
});
