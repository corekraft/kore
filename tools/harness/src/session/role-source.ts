// Where a role's agent definition is read: .claude/agents/<role>.md for every role, the same file
// `hc run claude --agent <role>` reads, so both launch paths start the same definition. The
// factory-roles flag that once read dark definitions from .claude/factory is decommissioned
// (owner, 2026-11-30); .claude/factory keeps only the lab expectations.

/** The definition a role is read from, relative to the checkout. */
export function definitionPath(role: string): string {
  return `.claude/agents/${role}.md`;
}
