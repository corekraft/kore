import { loadRepository } from "../config/index.js";
import { hostRoot, lockScope } from "./host-locks.js";
import { HOST_LEASE } from "./host-lease.js";
import { isSet, liveEnvironment } from "./live-environment.js";
import { holdEnvironmentLock, inheritsLock, type HeldLock } from "./lock.js";

const DEFAULT_WAIT_MS = 10 * 60 * 1000;

interface ProcessHooks {
  on: (event: string, handler: () => void) => unknown;
  exit: (code: number) => unknown;
}

interface HoldOptions {
  scope?: () => Promise<string>;
  process?: ProcessHooks;
  waitMs?: number;
}

export async function holdLiveLock(options: HoldOptions = {}): Promise<void> {
  if (isSet(process.env.KORE_RUN_INTEGRATION)) {
    throw new Error(
      "KORE_RUN_INTEGRATION is retired; set KORE_RUN_LIVE=1 instead (the live specs were renamed from integration specs)",
    );
  }
  if (isSet(process.env.KORE_INTEGRATION_LOCK_WAIT_MS)) {
    throw new Error(
      "KORE_INTEGRATION_LOCK_WAIT_MS is retired; set KORE_LIVE_LOCK_WAIT_MS instead (the live specs were renamed from integration specs)",
    );
  }
  if (process.env.KORE_RUN_LIVE !== "1") {
    return;
  }
  const environment = liveEnvironment();
  const scope = await (
    options.scope ??
    (async () => lockScope((await loadRepository(environment)).environment))
  )();
  const root = hostRoot();
  const lock = `${root}/.kore/locks/${scope}.lock`;
  if (await inheritsLock(lock, scope)) {
    return;
  }
  const waitMs =
    options.waitMs ??
    Number(process.env.KORE_LIVE_LOCK_WAIT_MS ?? DEFAULT_WAIT_MS);
  const lease = await holdEnvironmentLock(root, HOST_LEASE, { waitMs });
  let held: HeldLock;
  try {
    held = await holdEnvironmentLock(root, scope, { waitMs });
  } catch (error) {
    await lease.release();
    throw error;
  }
  const releaseSync = () => {
    held.releaseSync();
    lease.releaseSync();
  };
  const hooks = options.process ?? process;
  hooks.on("exit", releaseSync);
  for (const [signal, code] of [
    ["SIGINT", 130],
    ["SIGTERM", 143],
  ] as const) {
    hooks.on(signal, () => {
      releaseSync();
      hooks.exit(code);
    });
  }
}
