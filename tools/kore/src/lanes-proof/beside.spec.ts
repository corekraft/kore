import { expect, test, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { lanesProofToken, lanesProofUpBeside } from "./up.js";

const commit = "3f9a1c2d4e5f60718293a4b5c6d7e8f901234567";
const root = "/work/kore";
const file = `${root}/tools/kore/src/lanes-proof/compose.yaml`;
const runName = /^lanes-proof-3f9a1c2d4e5f-[0-9a-f]{6}$/;
const noLock = <T>(operation: () => Promise<T>) => operation();

type Call = { line: string; env: Record<string, string | undefined> | undefined };

function fakeRunner(options: { dirty?: string; failing?: string; token?: string } = {}) {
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

test("up --beside builds under the build lock of its checkout, then starts the run", async () => {
  const { runner, calls } = fakeRunner();
  const order: string[] = [];
  const lock = async <T>(operation: () => Promise<T>) => {
    order.push("lock:take");
    try {
      return await operation();
    } finally {
      order.push("lock:release");
    }
  };
  await lanesProofUpBeside({ root, runner, pause: async () => {}, withBuildLock: lock, announce: () => {} });
  expect(lines(calls).filter((line) => line.includes("jibDockerBuild"))).toHaveLength(1);
  expect(order).toEqual(["lock:take", "lock:release"]);
});

test("up --beside refuses a checkout with changes, and builds nothing", async () => {
  const { runner, calls } = fakeRunner({ dirty: " M src/a.ts\n?? b.txt\n" });
  await expect(beside(runner)).rejects.toThrow(
    "lanes-proof up needs a clean checkout: M src/a.ts, ?? b.txt differ from HEAD. Commit them, then run `kore lanes-proof up` again.",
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
