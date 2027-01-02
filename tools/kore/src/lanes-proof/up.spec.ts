import { expect, test, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { lanesProofCommand, lanesProofDown, lanesProofUp } from "./up.js";

const commit = "3f9a1c2d4e5f60718293a4b5c6d7e8f901234567";
const root = "/work/kore";

function stdoutOf(command: string, args: readonly string[]): string {
  if (command === "git") {
    return `${commit}\n`;
  }
  if (args.includes("ls")) {
    return "image-of-the-run\n";
  }
  return "";
}

function fakeRunner(failing?: string): { runner: Runner; calls: string[] } {
  const calls: string[] = [];
  const runner: Runner = {
    run: vi.fn(
      async (command: string, args: readonly string[]): Promise<RunResult> => {
        const line = [command, ...args].join(" ");
        calls.push(line);
        if (failing !== undefined && line.includes(failing)) {
          throw new Error(`${line} failed (1): stopped by the test`);
        }
        return { stdout: stdoutOf(command, args), stderr: "", code: 0 };
      },
    ),
  };
  return { runner, calls };
}

test("up builds the image, starts the database, then the migration, then Lanes", async () => {
  const { runner, calls } = fakeRunner();
  await lanesProofUp({ root, runner, port: 18080 });
  const at = (text: string) => calls.findIndex((line) => line.includes(text));
  expect(at("jibDockerBuild")).toBeGreaterThan(-1);
  expect(at("jibDockerBuild")).toBeLessThan(at("up -d --wait db"));
  expect(at("up -d --wait db")).toBeLessThan(at("run --rm migrate"));
  expect(at("run --rm migrate")).toBeLessThan(at("up -d --wait lanes"));
});

test("up stops before Lanes starts when the migration fails, and names the step", async () => {
  const { runner, calls } = fakeRunner("run --rm migrate");
  await expect(lanesProofUp({ root, runner, port: 18080 })).rejects.toThrow(
    "lanes-proof up stopped at the migration: docker-cli-plugin-docker-compose",
  );
  expect(calls.some((line) => line.includes("up -d --wait lanes"))).toBe(false);
});

test("down removes the containers, network and volumes, then the images of the run", async () => {
  const { runner, calls } = fakeRunner();
  await lanesProofDown({ root, runner });
  const at = (text: string) => calls.findIndex((line) => line.includes(text));
  expect(at("down --volumes --remove-orphans")).toBeGreaterThan(-1);
  expect(at("image rm --force image-of-the-run")).toBeGreaterThan(
    at("down --volumes --remove-orphans"),
  );
});

test("up reads the commit from git and returns the image tagged with it", async () => {
  const { runner } = fakeRunner();
  const started = await lanesProofUp({ root, runner, port: 18080 });
  expect(started).toEqual({
    commit,
    image: `kore-lanes-proof:${commit}`,
    url: "http://127.0.0.1:18080/health",
  });
});

test("the command refuses an action it does not know, and names the two it has", async () => {
  const { runner } = fakeRunner();
  await expect(
    lanesProofCommand({ action: "start", root, runner }),
  ).rejects.toThrow(
    'No action named "start". Run `kore lanes-proof up` or `kore lanes-proof down`.',
  );
  expect(runner.run).not.toHaveBeenCalled();
});
