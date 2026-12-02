import { randomUUID } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import { link, mkdir, open, rm } from "node:fs/promises";
import { hostname, uptime } from "node:os";
import { join } from "node:path";
import {
  errorCode,
  processAlive,
  readOwner,
  type LockOwner,
} from "./lock-owner.js";
import {
  judge,
  recover,
  refusal,
  type LockPaths,
  type LockProbes,
} from "./lock-recovery.js";

export interface LockOptions {
  isProcessAlive?: (pid: number) => boolean;
  bootTime?: () => number;
  onRecover?: (message: string) => void;
  waitMs?: number;
  onWait?: (message: string) => void;
  pollMs?: number;
}

export const HELD_LOCK_ENV = "KORE_HELD_ENVIRONMENT_LOCK";

export interface HeldLock {
  release: () => Promise<void>;
  releaseSync: () => void;
}

async function acquire(
  lock: string,
  staging: string,
  owner: LockOwner,
): Promise<boolean> {
  await rm(staging, { force: true });
  const handle = await open(staging, "wx");
  try {
    await handle.writeFile(JSON.stringify(owner));
  } finally {
    await handle.close();
  }
  try {
    await link(staging, lock);
    return true;
  } catch (error) {
    if (errorCode(error) === "EEXIST") {
      return false;
    }
    throw error;
  } finally {
    await rm(staging, { force: true });
  }
}

async function recoverStale(
  environment: string,
  paths: LockPaths,
  probes: LockProbes,
  take: () => Promise<boolean>,
): Promise<LockOwner> {
  const verdict = await judge(paths.lock, probes);
  if (!verdict.dead) {
    throw refusal(environment, paths.lock, verdict.reason, verdict.fix);
  }
  const recovered = await recover(paths, probes);
  if (recovered === undefined || !(await take())) {
    throw refusal(
      environment,
      paths.lock,
      "another process is recovering or has just taken it",
      `Retry shortly; if it persists, check ${paths.recovery} and ${paths.lock}.`,
    );
  }
  return recovered;
}

export async function inheritsLock(lock: string, environment: string) {
  const held = (process.env[HELD_LOCK_ENV] ?? "")
    .split(",")
    .map((entry) => entry.split(":"))
    .find(([name]) => name === environment);
  const token = held?.[1];
  return token !== undefined && (await readOwner(lock))?.token === token;
}

function readOwnerSync(lock: string): { token?: string } | undefined {
  try {
    return JSON.parse(readFileSync(lock, "utf8")) as { token?: string };
  } catch {
    return undefined;
  }
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function acquireOrWait(
  environment: string,
  paths: LockPaths,
  probes: LockProbes,
  options: LockOptions,
  take: () => Promise<boolean>,
): Promise<void> {
  const onRecover =
    options.onRecover ??
    ((message: string) => process.stderr.write(`${message}\n`));
  const onWait =
    options.onWait ??
    ((message: string) => process.stderr.write(`${message}\n`));
  const waitMs = options.waitMs ?? 0;
  let announced = false;
  const pollMs = options.pollMs ?? 1000;
  const lock = paths.lock;
  const deadline = Date.now() + waitMs;
  while (!(await take())) {
    const verdict = await judge(lock, probes);
    if (!verdict.dead && verdict.gone === true) {
      continue;
    }
    if (!verdict.dead && verdict.live === true && Date.now() < deadline) {
      if (!announced) {
        announced = true;
        const holder = await readOwner(lock);
        const where = holder?.cwd === undefined ? "" : ` in ${holder.cwd}`;
        onWait(
          `waiting for ${environment}: ${verdict.reason}${where} (lock ${lock}); waiting up to ${waitMs} ms`,
        );
      }
      await sleep(Math.min(pollMs, Math.max(deadline - Date.now(), 1)));
      continue;
    }
    if (!verdict.dead && verdict.live === true && waitMs > 0) {
      throw refusal(
        environment,
        lock,
        `${verdict.reason}; waited ${waitMs} ms`,
        verdict.fix,
      );
    }
    const recovered = await recoverStale(environment, paths, probes, take);
    onRecover(
      `recovered stale lock ${lock} left by pid ${recovered.pid} (acquired ${recovered.acquiredAt}); the previous mutation was interrupted, so check \`kore journal\` before trusting the environment state`,
    );
    break;
  }
}

export async function holdEnvironmentLock(
  root: string,
  environment: string,
  options: LockOptions = {},
): Promise<HeldLock> {
  return await takeLock(root, environment, options, true);
}

async function takeLock(
  root: string,
  environment: string,
  options: LockOptions,
  exportToken: boolean,
): Promise<HeldLock> {
  const probes: LockProbes = {
    isAlive: options.isProcessAlive ?? processAlive,
    bootTime: options.bootTime ?? (() => Date.now() - uptime() * 1000),
  };
  const base = join(root, ".kore", "locks");
  const lock = join(base, `${environment}.lock`);
  const paths: LockPaths = { lock, recovery: `${lock}.recovery` };
  await mkdir(base, { recursive: true });

  const owner: LockOwner = {
    pid: process.pid,
    host: hostname(),
    token: randomUUID(),
    acquiredAt: new Date().toISOString(),
    cwd: process.cwd(),
  };
  const staging = join(base, `${environment}.${owner.token}.tmp`);
  const take = () => acquire(lock, staging, owner);

  await acquireOrWait(environment, paths, probes, options, take);

  const previous = process.env[HELD_LOCK_ENV];
  if (exportToken) {
    process.env[HELD_LOCK_ENV] = [previous, `${environment}:${owner.token}`]
      .filter((entry) => entry !== undefined && entry !== "")
      .join(",");
  }
  let released = false;
  const restoreEnv = () => {
    if (exportToken) {
      if (previous === undefined) {
        delete process.env[HELD_LOCK_ENV];
      } else {
        process.env[HELD_LOCK_ENV] = previous;
      }
    }
  };
  const releaseSync = () => {
    if (released) {
      return;
    }
    released = true;
    restoreEnv();
    process.off("exit", releaseSync);
    if (readOwnerSync(lock)?.token === owner.token) {
      rmSync(lock, { force: true });
    }
  };
  process.once("exit", releaseSync);
  return {
    release: async () => {
      if (released) {
        return;
      }
      released = true;
      restoreEnv();
      process.off("exit", releaseSync);
      if ((await readOwner(lock))?.token === owner.token) {
        await rm(lock, { force: true });
      }
    },
    releaseSync,
  };
}

export async function withEnvironmentLock<T>(
  root: string,
  environment: string,
  operation: () => Promise<T>,
  options: LockOptions = {},
): Promise<T> {
  const lock = join(root, ".kore", "locks", `${environment}.lock`);
  if (await inheritsLock(lock, environment)) {
    return await operation();
  }
  const held = await takeLock(root, environment, options, false);
  try {
    return await operation();
  } finally {
    await held.release();
  }
}
