import { expect, test, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { lanesProofUp } from "./up.js";

const commit = "3f9a1c2d4e5f60718293a4b5c6d7e8f901234567";
const root = "/work/kore";
const builtHash = "a".repeat(64);
const otherHash = "b".repeat(64);
const pause = async () => {};
const noLock = <T>(operation: () => Promise<T>) => operation();

function fakeRunner(imageHash: string) {
  const calls: string[] = [];
  const run = async (
    command: string,
    args: readonly string[],
  ): Promise<RunResult> => {
    calls.push([command, ...args].join(" "));
    const answers: [boolean, string][] = [
      [args.includes("--porcelain"), ""],
      [command === "git", `${commit}\n`],
      [
        command === "docker" && args.includes("sha256sum"),
        `${imageHash}  /app/app.jar\n${builtHash}  /built/app.jar\n`,
      ],
    ];
    const stdout = answers.find(([match]) => match)?.[1] ?? "";
    return { stdout, stderr: "", code: 0 };
  };
  return { runner: { run: vi.fn(run) } as Runner, calls };
}

const at = (calls: string[], text: string) =>
  calls.findIndex((line) => line.includes(text));

test("up clears the Jib cache before the image build, and checks the image jar after the build", async () => {
  const { runner, calls } = fakeRunner(builtHash);
  await lanesProofUp({ root, runner, pause, withLock: noLock });
  expect(calls[at(calls, "rm -rf")]).toBe(
    `rm -rf ${root}/apps/lanes/build/jib-cache`,
  );
  expect(at(calls, "rm -rf")).toBeLessThan(at(calls, "jibDockerBuild"));
  expect(at(calls, "jibDockerBuild")).toBeLessThan(
    at(calls, "--entrypoint sha256sum"),
  );
  expect(at(calls, "--entrypoint sha256sum")).toBeLessThan(
    at(calls, "up -d --wait db"),
  );
});

test("up refuses to start Lanes when the image's app.jar differs from the built jar", async () => {
  const { runner, calls } = fakeRunner(otherHash);
  await expect(
    lanesProofUp({ root, runner, pause, withLock: noLock }),
  ).rejects.toThrow(
    "lanes-proof up stopped at the image jar check: The image's /app/app.jar differs from apps/lanes/build/image/app/app.jar",
  );
  expect(at(calls, "up -d --wait db")).toBe(-1);
  expect(at(calls, "up -d --wait lanes")).toBe(-1);
});
