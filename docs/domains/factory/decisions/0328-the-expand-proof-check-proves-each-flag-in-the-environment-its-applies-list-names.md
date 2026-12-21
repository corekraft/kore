---
status: accepted
summary: The expand-proof check proves each added flag in the environment its applies list names on main, and outside local it counts only a live run in that environment.
date: 2026-12-21
last-verified: 2026-12-21
---

# The expand-proof check proves each flag in the environment its applies list names

Refines: [The judge precheck accepts a contract once its expand step is proven](0107-the-judge-precheck-accepts-a-contract-once-its-expand-step-is-proven.md)

Refines: [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md)

## Context

`harness judge expand-proof` refuses an expand pull request until each flag it
adds has a confirmed verification outcome on main. The command read only the
local overlay's environment names, so a flag whose `applies` list has no
`local` could never pass, whatever its outcome said. Many flags in the flag
catalog apply to vps, managed-example, nonprod or prod only, and an expand step
that adds one of them was refused for good. The owner ordered that the fix keep the demand
for a recorded proof: no skip, no hand line and no waiver.

## Decision

A flag's proving environment is the lowest environment on this ladder that its
`applies` list names: local, vps, managed-example, nonprod, prod. The command
reads that list from the flag catalog on main, not from the patch of the expand
pull request.

- A flag whose list names local is proven in local, as before. The names are
  local and its kube context, and any source counts.
- Any other flag is proven only by a confirmed verification outcome on main
  whose environment is its proving environment and whose source is a live run.
  An owner waiver does not count, and neither does a release-gate clearance.
- The command fails closed. A flag that the catalog on main does not list, a
  catalog that cannot be read, and a flag whose list names no environment on
  the ladder are each refused, and the refusal names the fix.
- A refusal for a flag outside local names its environment, so the outcome is
  recorded in that environment.

## Consequences

- A vps-only or prod-only flag is proven by a live run recorded in its own
  environment. The run records on an idea of its own, and that idea's issue
  closes on the record. The flag is never waived.
- A local outcome no longer proves a flag that does not apply to local.
- A flag that applies to local is checked exactly as before.
- The command makes one more read of the catalog on main, and reads the outcome
  records once for each proving environment that its expand pull request needs.
