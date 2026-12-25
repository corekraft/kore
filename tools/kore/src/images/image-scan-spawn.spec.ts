import { expect, test } from "vitest";
import { outputLimitBytes, resultOfSpawn } from "./image-scan-spawn.js";

const spawnError = (code: string) =>
  Object.assign(new Error(`spawnSync syft ${code}`), { code });

test("reports a missing tool, a spawn error with code ENOENT, as exit code 127", () => {
  const result = resultOfSpawn(
    "syft",
    { status: null, stdout: null, stderr: null, error: spawnError("ENOENT") },
    0,
  );
  expect(result.code).toBe(127);
});

test("names the output limit and its fix when a command writes more output than the limit", () => {
  expect(() =>
    resultOfSpawn(
      "grype",
      {
        status: null,
        stdout: null,
        stderr: null,
        error: spawnError("ENOBUFS"),
      },
      0,
    ),
  ).toThrow(
    `grype wrote more output than the ${outputLimitBytes} byte limit. Raise outputLimitBytes in image-scan-spawn.ts, then scan again.`,
  );
});

test("throws a spawn error that is not a missing tool, with the command and the error", () => {
  expect(() =>
    resultOfSpawn(
      "syft",
      { status: null, stdout: null, stderr: null, error: spawnError("EACCES") },
      0,
    ),
  ).toThrow(
    "syft could not start: spawnSync syft EACCES. Check that syft is installed and can run, then scan again.",
  );
});

test("reports a command that reaches its time limit as timed out, not as a spawn error", () => {
  const result = resultOfSpawn(
    "syft",
    {
      status: null,
      stdout: null,
      stderr: null,
      error: spawnError("ETIMEDOUT"),
    },
    300_000,
  );
  expect(result).toEqual({
    code: 1,
    stdout: "",
    stderr: "",
    timedOut: true,
    durationMs: 300_000,
  });
});

test("returns the exit code and both outputs of a command that ran", () => {
  const result = resultOfSpawn(
    "grype",
    { status: 0, stdout: "{}", stderr: "", error: undefined },
    42,
  );
  expect(result).toEqual({
    code: 0,
    stdout: "{}",
    stderr: "",
    durationMs: 42,
  });
});
