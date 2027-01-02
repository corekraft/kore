import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { lanesProofCommand, lanesProofDown, lanesProofUp } from "./up.js";

const commit = "3f9a1c2d4e5f60718293a4b5c6d7e8f901234567";
const root = "/work/kore";
const pause = async () => {};

function fakeRunner(failing?: string, dirty = "") {
  const calls: string[] = [];
  const run = async (
    command: string,
    args: readonly string[],
  ): Promise<RunResult> => {
    const line = [command, ...args].join(" ");
    calls.push(line);
    if (failing !== undefined && line.includes(failing)) {
      throw new Error(`${line} failed (1): stopped by the test`);
    }
    const answers: [boolean, string][] = [
      [args.includes("--porcelain"), dirty],
      [command === "git", `${commit}\n`],
      [args.includes("ls"), "image-of-the-run\n"],
    ];
    const stdout = answers.find(([match]) => match)?.[1] ?? "";
    return { stdout, stderr: "", code: 0 };
  };
  return { runner: { run: vi.fn(run) } as Runner, calls };
}

const at = (calls: string[], text: string) =>
  calls.findIndex((line) => line.includes(text));

test("up starts clean, builds, starts the database, migrates, starts Lanes, checks its health, and returns the commit", async () => {
  const { runner, calls } = fakeRunner();
  const started = await lanesProofUp({ root, runner, pause });
  const order = [
    "down --volumes",
    "jibDockerBuild",
    "up -d --wait db",
    "run --rm migrate",
    "up -d --wait lanes",
    "curl",
  ];
  const positions = order.map((text) => at(calls, text));
  expect(positions.every((position) => position >= 0)).toBe(true);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
  expect(started).toEqual({
    commit,
    image: `kore-lanes-proof:${commit}`,
    url: "http://127.0.0.1:18080/health",
  });
});

test("up stops before Lanes starts when the migration fails, and names the step", async () => {
  const { runner, calls } = fakeRunner("run --rm migrate");
  await expect(lanesProofUp({ root, runner, pause })).rejects.toThrow(
    "lanes-proof up stopped at the migration: docker-cli-plugin-docker-compose",
  );
  expect(at(calls, "up -d --wait lanes")).toBe(-1);
});

test("up refuses a checkout with changes, names the files and builds nothing", async () => {
  const { runner, calls } = fakeRunner(undefined, " M src/a.ts\n?? b.txt");
  await expect(lanesProofUp({ root, runner, pause })).rejects.toThrow(
    "M src/a.ts, ?? b.txt differ from HEAD. Commit them, then run `kore lanes-proof up` again.",
  );
  expect(at(calls, "jibDockerBuild")).toBe(-1);
});

test("up fails the health check after 60 tries, and names the logs command", async () => {
  const { runner, calls } = fakeRunner("curl");
  await expect(lanesProofUp({ root, runner, pause })).rejects.toThrow(
    "lanes-proof up stopped at the health check: http://127.0.0.1:18080/health did not answer after 60 tries. Run `docker-cli-plugin-docker-compose -p lanes-proof -f",
  );
  expect(calls.filter((line) => line.includes("curl"))).toHaveLength(60);
});

test("the Lanes service reads the database that the migration filled", () => {
  const compose = readFileSync(
    new URL("./compose.yaml", import.meta.url),
    "utf8",
  );
  expect(compose).toContain(
    "SPRING_DATASOURCE_URL: jdbc:postgresql://db:5432/lanes",
  );
});

test("down removes the containers, network and volumes, then the images of the run", async () => {
  const { runner, calls } = fakeRunner();
  await lanesProofDown({ root, runner });
  expect(at(calls, "image rm --force image-of-the-run")).toBeGreaterThan(
    at(calls, "down --volumes --remove-orphans"),
  );
});

test("the command refuses an action it does not know, and names the two it has", async () => {
  const { runner } = fakeRunner();
  await expect(
    lanesProofCommand({ action: "start", repository: { root }, runner }),
  ).rejects.toThrow(
    'No action named "start". Run `kore lanes-proof up` or `kore lanes-proof down`.',
  );
  expect(runner.run).not.toHaveBeenCalled();
});
