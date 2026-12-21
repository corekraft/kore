---
status: accepted
summary: The expand-proof check proves each added flag in the environment its applies list names on main, and outside local it counts only a live run in that environment.
date: 2026-12-21
last-verified: 2026-12-21
---

# The expand-proof check proves each flag in the environment its applies list names

Refines: [The judge precheck accepts a contract once its expand step is proven](0107-the-judge-precheck-accepts-a-contract-once-its-expand-step-is-proven.md) and [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md)

## Context

`harness judge expand-proof` demands a confirmed verification outcome on main for each flag an expand pull request adds. It read only the local environment names, so a flag whose `applies` list has no `local` could never pass. The fix keeps the demand for a recorded proof: no skip, no hand line, no waiver.

## Decision

A flag's proving environment is the lowest environment on this ladder that its `applies` list names: local, vps, managed-example, nonprod, prod. The command reads that list from the flag catalog on main, not from the patch.

- A flag that names local is proven in local, as before, with the same names and sources.
- Any other flag is proven only by a confirmed verification outcome on main in its proving environment, whose source is a live run. An owner waiver does not count.
- The command fails closed. A flag the catalog on main does not list, an unreadable catalog, and a flag that names no environment on the ladder are each refused, and the refusal names the fix.
- A refusal for a flag outside local names its environment, so the outcome is recorded there.

## Consequences

- A vps-only or prod-only flag is proven by a live run recorded in its own environment. The run records on its own idea.
- A local outcome no longer proves a flag that does not apply to local.
- The command makes one more read of the catalog on main.
