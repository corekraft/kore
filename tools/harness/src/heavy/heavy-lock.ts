import { spawn } from "node:child_process";
import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { constants } from "node:os";
import { basename, dirname, join } from "node:path";
import type { LockOutcome, LockRequest } from "./heavy-run.js";
import { EXIT_NOT_RUN } from "./heavy-run-rules.js";

const RUN_SCRIPT = 'printf started >&3; exec 3>&-; exec "$0" "$@"';

function exitCodeOf(
  code: number | null,
  signal: NodeJS.Signals | null,
): number {
  if (code !== null) {
    return code;
  }
  return 128 + (signal === null ? 0 : (constants.signals[signal] ?? 0));
}

function reasonOf(code: number | null, request: LockRequest): string {
  return code === EXIT_NOT_RUN
    ? `the wait for the heavy lock ended after ${request.waitSeconds} seconds, so run the command again when the holder of the lock finishes`
    : `the heavy lock at ${request.lockPath} could not be taken (flock exit ${String(code)}), so check that the lock folder exists and is writable, then run the command again`;
}

export function takeHeavyLock(request: LockRequest): Promise<LockOutcome> {
  mkdirSync(dirname(request.lockPath), { recursive: true });
  return new Promise((resolve) => {
    let started = false;
    const child = spawn(
      "flock",
      [
        "-w",
        String(request.waitSeconds),
        "-E",
        String(EXIT_NOT_RUN),
        request.lockPath,
        "sh",
        "-c",
        RUN_SCRIPT,
        ...request.argv,
      ],
      {
        cwd: request.cwd,
        env: request.env as NodeJS.ProcessEnv,
        stdio: ["inherit", "inherit", "inherit", "pipe"],
      },
    );
    child.stdio[3]?.on("data", () => {
      started = true;
    });
    child.on("error", (error) =>
      resolve({
        started: false,
        reason: `flock did not start (${error.message}), so install flock or put it on PATH, then run the command again`,
      }),
    );
    child.on("close", (code, signal) =>
      resolve(
        started
          ? { started: true, code: exitCodeOf(code, signal) }
          : { started: false, reason: reasonOf(code, request) },
      ),
    );
  });
}

export function canonicalPath(path: string): string {
  let existing = path;
  const missing: string[] = [];
  while (!existsSync(existing) && dirname(existing) !== existing) {
    missing.unshift(basename(existing));
    existing = dirname(existing);
  }
  return join(realpathSync(existing), ...missing);
}
