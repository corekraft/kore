---
status: accepted
summary: Refines ADR 0091: the decision-page role gets its own guard group, an allowlist of its harness, GitHub read and file-write commands, because it runs unattended and holds no containment of its own yet. The freeze still holds for every other role and for new rule families outside this group.
date: 2026-12-07
last-verified: 2026-12-07
---

# ADR 0230: The decision-page role has a bounded guard group

Source: [Classify the decision-page role in the hook guard](https://github.com/corekraft/kore/issues/3479)

Refines: [ADR 0091](0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md).

## Context

The decision-page role writes one owner decision page per run, unattended
([ADR 0223](../../../decisions/0223-every-owner-decision-comes-as-a-self-contained-page-with-intent-diagrams-and-options.md)).
ADR 0091 says containment comes from identities and a sandbox, not role guards,
and freezes new guards. Until that containment exists for this role, the role's
own definition is the only other bound, and a definition is prose. The role's
Bash could then commit, push, merge, comment on GitHub, activate a flag or write
any file in the worktree.

## Decision

- The decision-page role has its own guard group in `guard-roles.ts`. The
  guard gives it no read-only or delivery group, so neither inherits the
  writer's commit and push or the read-only role's unbounded Bash.
- Its Bash is an allowlist: the read-only harness commands, `decision page`
  check, render and publish, `session report`, and reads of issues and pull
  requests. Everything else is refused, with the rule that names the refusal:
  `role-page-git`, `role-page-github`, `role-page-gated`, `role-page-only`,
  `role-page-file` and `role-worktree`.
- Its file writes go only to `.kore/report/decision-page-<n>.json` and
  `.html` in its worktree, and to scratch files under `/tmp`.
- `publish` runs its own git and gh calls inside the harness, so the guard
  does not see them and does not stop it.
- The new rules are enforced, as the role rules already are, because the role
  must be refused. They are not audit rules.
- Other roles keep their groups and their checks unchanged.

## Consequences

- A new guard rule family now exists. The freeze in ADR 0091 still applies to
  any further rule family or guard outside this group.
- The guard names this role's rules in `.claude/guardrails.yaml`, so the
  committed inventory test keeps them listed.
- A future sandbox for the decision-page role can replace this group. That
  change then needs its own decision.
