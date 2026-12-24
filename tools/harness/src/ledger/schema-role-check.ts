import type { Kind } from "./schema.js";

const ROLE_CHECK_KINDS: readonly Kind[] = ["judge.role-check"];
const ROLE = /^[\w.:/#@-]{1,128}$/;

export const ROLE_CHECK_ACTS = [
  "merge",
  "approve",
  "send back",
  "land",
] as const;
export type RoleCheckAct = (typeof ROLE_CHECK_ACTS)[number];

export const ROLE_CHECK_CAUSES = [
  "processes-unreadable",
  "start-unreadable",
  "no-claude",
  "no-role",
  "no-name",
  "sessions-differ",
  "wrong-role",
  "ledger-unreadable",
  "no-launch-record",
  "record-differs",
  "check-failed",
] as const;
export type RoleCheckCause = (typeof ROLE_CHECK_CAUSES)[number];

export interface RoleCheckOrigin {
  act: RoleCheckAct;
  cause: RoleCheckCause;
  wouldRefuse: boolean;
  roleFound: string;
}

export const ROLE_CHECK_RULES = [
  {
    field: "roleFound",
    check: (v: unknown) => typeof v === "string" && ROLE.test(v),
    hint: "must be a role name of letters, digits or -",
    kinds: ROLE_CHECK_KINDS,
    optional: true,
  },
  {
    field: "act",
    check: (v: unknown) => ROLE_CHECK_ACTS.includes(v as RoleCheckAct),
    hint: `must be one of ${ROLE_CHECK_ACTS.join(", ")}`,
    kinds: ROLE_CHECK_KINDS,
  },
  {
    field: "cause",
    check: (v: unknown) => ROLE_CHECK_CAUSES.includes(v as RoleCheckCause),
    hint: `must be one of ${ROLE_CHECK_CAUSES.join(", ")}`,
    kinds: ROLE_CHECK_KINDS,
    optional: true,
  },
  {
    field: "wouldRefuse",
    check: (v: unknown) => typeof v === "boolean",
    hint: "must be true or false",
    kinds: ROLE_CHECK_KINDS,
  },
] as const;
