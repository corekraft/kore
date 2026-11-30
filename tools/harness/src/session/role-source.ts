// Where a role's agent definition is read (idea 0090). The factory's eleven roles keep their
// definitions under .claude/factory/<role>/agent.md, which Claude Code never loads as project
// subagents, so they stay dark and do not clash with the live roles of the same name. Only while
// the factory-roles flag is on in the local overlay do spawn, tier and exec read them; off, every
// role reads .claude/agents/<role>.md exactly as before.
import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

/** The flag that starts the factory roles from their factory definitions; off in every overlay until activated. */
export const FACTORY_ROLES_FLAG = "factory-roles";

/** The roles the factory defines under .claude/factory, each with a guard group (guard-roles.ts). */
export const FACTORY_ROLES: readonly string[] = [
  "orchestrator",
  "griller",
  "answerer",
  "reader",
  "advisor",
  "ticket-review",
  "writer",
  "principles-review",
  "evidence-freshness",
  "release-gate",
  "goal-check",
];

const FLAG_ENVIRONMENT = "local";

/**
 * The definition a role is read from, relative to the checkout: always .claude/agents, where
 * `hc run claude --agent <role>` reads it too, so both launch paths start the same definition. The
 * factory-only roles live there since the owner's decision of 2026-11-30; .claude/factory keeps the
 * lab expectations. The flag still binds the factory roles' guard groups.
 */
export function definitionPath(role: string, _factoryOn: boolean): string {
  return `.claude/agents/${role}.md`;
}

/**
 * Whether the local overlay turns factory-roles on; off with no local overlay. A local overlay that
 * cannot be read or parsed throws its own actionable FlagError, so a malformed overlay is never read
 * as the flag being off.
 */
export async function factoryRolesOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(FLAG_ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, FLAG_ENVIRONMENT);
  return overlay.features[FACTORY_ROLES_FLAG] === true;
}
