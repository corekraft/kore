// The one list of guard roles (ADR 0078, ADR 0080). The guard rules read these groups. The bypass
// corpus (guard-corpus.ts) keeps its own role lists on purpose and is checked AGAINST this registry
// by roleCoverage in guard-corpus.spec.ts: that check fails in CI when a registry role has no corpus
// case or a corpus case names a role the registry lacks.
//
// The factory's roles (idea 0090) each sit in a group here; their definitions live in .claude/agents.
// Since #2806 (G2) the guard bounds a read-only role only by checkProtected: its definition disallows
// the file tools (#2847), and its shell and REPL are no longer checked. The groups below still name the roles,
// for that protected check.

/** Roles that read and report and never write a file, by their definitions: the delivery loop's, then the factory's. */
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

/** Delivery roles that report: the judge. Its shell takes the writer's checks (#2859); the flag marks only its session report, read outside the quoted body. */
export const REPORTING_ROLES = ["judge"];

/** Every guard role, once, in the order the guard reads them. */
export const GUARD_ROLES = [...READ_ONLY_ROLES, ...REPORTING_ROLES, "writer"];

/** Delivery roles: the reporting roles and the writer. Both are bounded to their own worktree for every file change. */
export const DELIVERY_ROLES = new Set<string>([...REPORTING_ROLES, "writer"]);
