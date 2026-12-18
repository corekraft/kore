import type { Environment } from "../config/index.js";

export type DeliveryPassEnvironment = Pick<Environment, "name" | "features">;

export type PartOutcome<T> =
  | { state: "skipped"; reason: "flag off"; flag: string }
  | { state: "decided"; decision: T }
  | { state: "refused"; reason: string };

export function readFlag(read: () => boolean): boolean {
  try {
    return read();
  } catch {
    return false;
  }
}

export function skipped(flag: string): PartOutcome<never> {
  return { state: "skipped", reason: "flag off", flag };
}

export function refused(reason: string): PartOutcome<never> {
  return { state: "refused", reason };
}

export function decided<T>(decision: T): PartOutcome<T> {
  return { state: "decided", decision };
}
