import { expect, test, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { lanesProofCommand } from "./command.js";
import { lanesProofDown } from "./down.js";
import { lanesProofToken } from "./token.js";
import { lanesProofUpBeside } from "./up.js";

const commit = "3f9a1c2d4e5f60718293a4b5c6d7e8f901234567";
const root = "/work/kore";
const file = `${root}/tools/kore/src/lanes-proof/compose.yaml`;
const runName = /^lanes-proof-3f9a1c2d4e5f-[0-9a-f]{6}$/;
const noLock = <T>(operation: () => Promise<T>) => operation();

type Call = { line: string; env: Record<string, string | undefined> | undefined };

function fakeRunner(options: { dirty?: string; failing?: string; token?: string; projects?: string } = {}) {
  const calls: Call[] = [];
  let head = commit;
  const run = async (
    command: string,
    args: readonly string[],
    call?: { env?: Record<string, string | undefined> },
  ): Promise<RunResult> => {
    const line = [command, ...args].join(" ");
    calls.push({ line, env: call?.env });
    if (options.failing !== undefined && line.includes(options.failing)) {
      throw Object.assign(new Error(`${line} failed`), { result: { code: 1, stdout: "" } });
    }
    if (command === "docker" && args.includes(`{{.Label "com.docker.compose.project"}}`)) {
      return { stdout: options.projects ?? "", stderr: "", code: 0 };
    }
    if (command === "curl") {
      return { stdout: options.token ?? "", stderr: "", code: 0 };
    }
    if (command === "git") {
      return { stdout: args.includes("status") ? (options.dirty ?? "") : `${head}\n`, stderr: "", code: 0 };
    }
    return { stdout: args.includes("port") ? "127.0.0.1:32894\n" : "", stderr: "", code: 0 };
  };
  const moveHead = (to: string) => {
    head = to;
  };
  return { runner: { run: vi.fn(run) } as Runner, calls, moveHead };
}

const lines = (calls: Call[]) => calls.map((call) => call.line);
const at = (calls: string[], text: string) => calls.findIndex((line) => line.includes(text));
const beside = (runner: Runner, announce: (line: string) => void = () => {}) =>
  lanesProofUpBeside({ root, runner, pause: async () => {}, withBuildLock: noLock, announce });

test("up --beside starts one named run, and returns its name, commit, image and the address Docker chose", async () => {
  const { runner } = fakeRunner();
  expect(await beside(runner)).toEqual({
    run: expect.stringMatching(runName),
    commit,
    image: `kore-lanes-proof:${commit}`,
    url: "http://127.0.0.1:32894/health",
  });
});

test("up --beside says the run name and the command that stops it", async () => {
  const { runner } = fakeRunner();
  const announced: string[] = [];
  const { run } = await beside(runner, (line) => announced.push(line));
  expect(announced).toEqual([`Run ${run} starts. To stop it, run \`kore lanes-proof down ${run}\`.`]);
});

test("up --beside runs each run under its own name, on ports Docker picks, and never under the plain name", async () => {
  const { runner, calls } = fakeRunner();
  const { run } = await beside(runner);
  const started = calls.find((call) => call.line.includes(`-p ${run} -f ${file} up -d --wait lanes`));
  expect(started?.env?.["LANES_PROOF_LANES_PORT"]).toBe("");
  expect(started?.env?.["LANES_PROOF_IDENTITY_PORT"]).toBe("");
  expect(lines(calls).some((line) => line.includes(" -p lanes-proof -f "))).toBe(false);
});

test("up --beside checks no other run, so it runs beside the runs of the same commit", async () => {
  const { runner, calls } = fakeRunner();
  await beside(runner);
  await beside(runner);
  expect(lines(calls).some((line) => line.includes("docker ps"))).toBe(false);
});

test("up --beside builds the image inside the build lock, and releases the lock after the build", async () => {
  const { runner, calls } = fakeRunner();
  const lock = async <T>(operation: () => Promise<T>) => {
    calls.push({ line: "lock:take", env: undefined });
    try {
      return await operation();
    } finally {
      calls.push({ line: "lock:release", env: undefined });
    }
  };
  await lanesProofUpBeside({ root, runner, pause: async () => {}, withBuildLock: lock, announce: () => {} });
  const around = lines(calls).filter((line) => line.startsWith("lock:") || line.includes("jibDockerBuild"));
  expect(around).toEqual(["lock:take", expect.stringContaining("jibDockerBuild"), "lock:release"]);
});

test("up --beside starts the database before it builds the image, so a down sees the run first", async () => {
  const { runner, calls } = fakeRunner();
  const { run } = await beside(runner);
  expect(at(lines(calls), `-p ${run} -f ${file} up -d --wait db`)).toBeLessThan(at(lines(calls), "jibDockerBuild"));
});

test("down keeps the images and names the run beside it, while that run is up", async () => {
  const run = "lanes-proof-3f9a1c2d4e5f-a1b2c3";
  const { runner, calls } = fakeRunner({ projects: `${run}\n` });
  await expect(lanesProofDown({ root, runner, withLock: noLock })).rejects.toThrow(
    `The plain run is down, but its images stay: ${run} still uses them. Run \`kore lanes-proof down <run name>\` for each of those runs, then run \`kore lanes-proof down\` again to remove the images.`,
  );
  expect(lines(calls).some((line) => line.includes("image rm"))).toBe(false);
});

test("token --run names the command that starts a run when that run is not up", async () => {
  const { runner } = fakeRunner({ failing: "port identity" });
  await expect(
    lanesProofToken({ root, runner, run: "lanes-proof-3f9a1c2d4e5f-a1b2c3", scopes: "read" }),
  ).rejects.toThrow("`kore lanes-proof up --beside`");
});

test("the command refuses --run with no run name, and names the run name form", async () => {
  const { runner } = fakeRunner();
  await expect(
    lanesProofCommand({
      action: "token",
      repository: { root },
      runner,
      parsed: { positional: [], flags: new Map<string, string | boolean>([["run", true], ["scopes", "read"]]) },
    }),
  ).rejects.toThrow("--run takes a run name such as lanes-proof-<12 hex>-<6 hex>.");
});

test("the command refuses --beside with a word after it, and runs nothing", async () => {
  const { runner, calls } = fakeRunner();
  await expect(
    lanesProofCommand({
      action: "up",
      repository: { root },
      runner,
      parsed: { positional: [], flags: new Map<string, string | boolean>([["beside", "now"]]) },
    }),
  ).rejects.toThrow('--beside takes no value, but it got "now".');
  expect(lines(calls)).toEqual([]);
});

test("up --beside refuses a checkout with changes, and builds nothing", async () => {
  const { runner, calls } = fakeRunner({ dirty: " M src/a.ts\n?? b.txt\n" });
  await expect(beside(runner)).rejects.toThrow(
    "lanes-proof up needs a clean checkout: M src/a.ts, ?? b.txt differ from HEAD. Commit them, then run `kore lanes-proof up --beside` again.",
  );
  expect(lines(calls).some((line) => line.includes("jibDockerBuild"))).toBe(false);
});

test("up --beside refuses a HEAD that moved while it waited for the build lock, and builds nothing", async () => {
  const { runner, calls, moveHead } = fakeRunner();
  const waited = async <T>(operation: () => Promise<T>) => {
    moveHead("8a1b2c3d4e5f60718293a4b5c6d7e8f901234567");
    return await operation();
  };
  await expect(
    lanesProofUpBeside({ root, runner, pause: async () => {}, withBuildLock: waited, announce: () => {} }),
  ).rejects.toThrow(`HEAD is 8a1b2c3d4e5f60718293a4b5c6d7e8f901234567, not ${commit}`);
  expect(lines(calls).some((line) => line.includes("jibDockerBuild"))).toBe(false);
});

test("up --beside stops at the step that failed, and names the run to stop", async () => {
  const { runner } = fakeRunner({ failing: "run --rm migrate" });
  await expect(beside(runner)).rejects.toThrow(
    /lanes-proof up stopped at the migration: .*To remove this run, run `kore lanes-proof down lanes-proof-3f9a1c2d4e5f-[0-9a-f]{6}`/,
  );
});

test("token --run prints the token of the identity mock of that run", async () => {
  const { runner, calls } = fakeRunner({ token: "header.payload.signature" });
  const answer = await lanesProofToken({
    root,
    runner,
    run: "lanes-proof-3f9a1c2d4e5f-a1b2c3",
    scopes: "read",
  });
  expect(answer).toBe("header.payload.signature");
  expect(lines(calls).some((line) => line.includes("-p lanes-proof-3f9a1c2d4e5f-a1b2c3") && line.includes("port identity 8081"))).toBe(true);
  expect(lines(calls).some((line) => line.includes("http://127.0.0.1:32894/token?scope=read"))).toBe(true);
});

test("token without --run still asks the identity mock of the plain run", async () => {
  const { runner, calls } = fakeRunner({ token: "header.payload.signature" });
  await lanesProofToken({ root, runner, scopes: "read" });
  expect(lines(calls).some((line) => line.includes("http://127.0.0.1:18081/token?scope=read"))).toBe(true);
});
