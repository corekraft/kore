import type { Kind } from "./schema-kinds.js";

const HOOK_TIME_KINDS: readonly Kind[] = ["hook.time"];

const HOOK_NAME = /^[\w.:-]{1,100}$/;

/**
 * The hook.time payload: which hook ran (its name, and its operand after a colon) and the CPU
 * milliseconds it used, both required. Written once per hook run, so `flow hooks` can read the
 * CPU a host spends on hooks per minute (#2354).
 */
export const HOOK_TIME_RULES = [
  {
    field: "hook",
    check: (v: unknown) => typeof v === "string" && HOOK_NAME.test(v),
    hint: "must be a hook name of letters, digits or . : -",
    kinds: HOOK_TIME_KINDS,
  },
  {
    field: "cpuMs",
    check: (v: unknown) =>
      typeof v === "number" && Number.isFinite(v) && v >= 0,
    hint: "must be a finite number of milliseconds, 0 or more",
    kinds: HOOK_TIME_KINDS,
  },
] as const;
