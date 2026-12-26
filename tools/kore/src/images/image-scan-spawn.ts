import type { CommandResult } from "./image-scan-runner.js";

export const missingToolCode = 127;
export const outputLimitBytes = 512 * 1024 * 1024;

export class ScanFailure extends Error {}

export function resultOfSpawn(
  command: string,
  spawned: {
    status: number | null;
    stdout: string | null;
    stderr: string | null;
    error?: NodeJS.ErrnoException | undefined;
  },
  durationMs: number,
): CommandResult {
  const stdout = spawned.stdout ?? "";
  const stderr = spawned.stderr ?? "";
  const error = spawned.error;
  if (error?.code === "ENOENT") {
    return { code: missingToolCode, stdout: "", stderr: "", durationMs };
  }
  if (error?.code === "ETIMEDOUT") {
    return { code: 1, stdout, stderr, timedOut: true, durationMs };
  }
  if (error?.code === "ENOBUFS") {
    throw new ScanFailure(
      `${command} wrote more output than the ${outputLimitBytes} byte limit. Raise outputLimitBytes in image-scan-spawn.ts, then scan again.`,
    );
  }
  if (error) {
    throw new ScanFailure(
      `${command} could not start: ${error.message}. Check that ${command} is installed and can run, then scan again.`,
    );
  }
  return { code: spawned.status ?? 1, stdout, stderr, durationMs };
}
