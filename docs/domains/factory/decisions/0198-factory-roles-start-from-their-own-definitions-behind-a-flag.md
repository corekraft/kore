---
status: accepted
summary: Refines "Agent roles run as Herdr panes from agent definitions": while factory-roles is on, session spawn, tier and exec read the eleven factory roles from .claude/factory, where Claude Code never loads them, and each role has a guard group; off, every role starts as before.
date: 2026-11-28
last-verified: 2026-11-28
---

# ADR 0198: Factory roles start from their own definitions behind a flag

Source: [idea 0090](../../../ideas/0090-factory-roles-spawn.md) (#2019)

Refines: [Agent roles run as Herdr panes from agent definitions](0078-agent-roles-run-as-herdr-panes.md)

## Context

The factory's eleven role definitions graduated from the herdr lab into
`.claude/factory/<role>/agent.md` (#1983), dark. Idea 0090 makes them startable
by `session spawn`. Four of them share a name with a live role (advisor,
reader, writer, principles-review), and Claude Code loads every file under
`.claude/agents/` as a project subagent in every session. A factory writer
placed there would be live at once, unflagged, and would clash with the live
writer of the same name.

## Decision

- **The definitions stay in `.claude/factory/`.** Each `agent.md` gains the
  front matter spawn needs (name, description, model, effort, tools) and an
  `## In Kore` section with the harness commands it runs. The four live roles'
  factory definitions keep their live commands (`decision make`,
  `review post`, `pr open`, `pr check`, `session report`).
- **The `factory-roles` flag picks the source.** It is a local harness flag,
  off. On, `session spawn`, `session tier` and `session exec` read
  `.claude/factory/<role>/agent.md` for the eleven roles; off, they read only
  `.claude/agents/` and refuse a factory-only role with the flag named. One
  module (`session/role-source.ts`) owns the choice.
- **Every factory role has a guard group.** All but the writer are read-only.
  A role whose job hands reads to a reader (advisor, answerer, evidence
  freshness) may run `session spawn --role reader` with no worktree, branch,
  tier override or second role, and `session wait`; no other role may spawn.
  The advisor keeps `decision make`. The live advisor ran unbounded, so the
  guard binds it only while the flag is on.
- **Handoffs between roles other than a reader are reported, not started.**
  The griller, orchestrator and release gate name the recipient and the
  artifact, and the caller routes it, until the ideas that own those handoffs
  (0091, 0093) give them a guard case.
- **The lab cases are an opt-in eval kind.** `eval.mjs --kind factory` runs
  each case against the role's factory definition, graded by a second model
  against its Expect and Never lines.

## Consequences

- With the flag off nothing changes: no live definition, guard bound or spawn
  refusal is different, apart from the new refusal message for a factory-only role.
- With the flag on in local, the whole delivery loop (writer, reviewer,
  reader, advisor) runs on the factory definitions, so turning it on needs the
  live outcome idea 0090 measures: each role spawned once, the guard corpus and
  the factory eval passing.
- The griller's issue writes in `/to-spec` and `/to-tickets` are refused by
  its read-only group. Letting it file tickets needs its own guard case first.

## Refinement, 2026-11-30: the factory-roles flag is decommissioned

At the owner's request the factory roles went live and the flag went away. The six factory-only roles moved into `.claude/agents/` (#2666), where both `session spawn` and `hc run claude --agent <role>` read them. The dark `.claude/factory/<role>/agent.md` copies were deleted (#2669), and `.claude/factory/` keeps only the lab expectations. `definitionPath` reads `.claude/agents/` for every role, and the guard binds the advisor as a read-only role at all times. `factory-roles` is gone from `infra/catalog/flags.yaml` and the local overlay. Its activation rested on the owner's waiver on #2019, not a live run.
