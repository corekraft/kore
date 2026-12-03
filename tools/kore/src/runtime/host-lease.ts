import { join } from "node:path";
import { hostRoot } from "./host-locks.js";
import { readOwner } from "./lock-owner.js";
import { inheritsLock, withEnvironmentLock, type LockOptions } from "./lock.js";

export const HOST_LEASE = "host-lease";

export async function withHostLease<T>(
  operation: () => Promise<T>,
  options: LockOptions = {},
): Promise<T> {
  return await withEnvironmentLock(hostRoot(), HOST_LEASE, operation, options);
}

export async function holdsHostLease(): Promise<boolean> {
  const lock = join(hostRoot(), ".kore", "locks", `${HOST_LEASE}.lock`);
  return (
    (await inheritsLock(lock, HOST_LEASE)) ||
    (await readOwner(lock))?.pid === process.pid
  );
}
