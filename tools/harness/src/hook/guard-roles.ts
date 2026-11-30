// The one list of guard roles (ADR 0078, ADR 0080). The guard rules read these groups. The bypass
// corpus (guard-corpus.ts) keeps its own role lists on purpose and is checked AGAINST this registry
// by roleCoverage in guard-corpus.spec.ts: that check fails in CI when a registry role has no corpus
// case or a corpus case names a role the registry lacks.
//
// The factory's roles (idea 0090) each sit in a group here. A role only the factory defines starts
// only while factory-roles is on (session/role-source.ts), so binding it changes nothing before then.

// The researcher and the challenger (#2368) write a decision brief and test one. Each posts through
// `harness decision post` (#2251, #2252), the one posting command the guard allows them (guard-role-shell.ts).
/** Roles that read and report and never write a file: the delivery loop's, then the factory's. */
export const READ_ONLY_ROLES = [
  "reader",
  "principles-review",
  "judgment",
  "researcher",
  "challenger",
  "advisor",
  "answerer",
  "orchestrator",
  "griller",
  "ticket-review",
  "evidence-freshness",
  "release-gate",
  "goal-check",
];

/** Roles the harness spawns in a pane for one notice, with no allowlist of its own. */
export const SPAWNED_ROLES = [
  "reader",
  "principles-review",
  "judgment",
  "researcher",
  "challenger",
];

/** Delivery roles that read and report: they may run the harness and gh/git queries but change no file. */
export const REPORTING_ROLES = ["judge"];

/** Read-only roles whose job hands reads to a reader: each may spawn a reader and wait on it, and spawn nothing else. */
export const CONSULTING_ROLES = ["advisor", "answerer", "evidence-freshness"];

/** Roles the guard binds only while factory-roles is on: the live advisor runs unbounded until then, as before. */
export const FLAGGED_ROLES = ["advisor"];

/** The harness commands a read-only role keeps from its live definition beyond the shared reads. */
export const ROLE_HARNESS: Readonly<Record<string, readonly string[]>> = {
  advisor: ["decision make"],
};

/** Every guard role, once, in the order the guard reads them. */
export const GUARD_ROLES = [...READ_ONLY_ROLES, ...REPORTING_ROLES, "writer"];

/** Delivery roles: the reporting roles and the writer, which alone may change files in its worktree. */
export const DELIVERY_ROLES = new Set<string>([...REPORTING_ROLES, "writer"]);
