---
status: accepted
summary: The judge precheck also reads a flag constant that a changed harness file imports from a harness module, through named re-exports to a fixed depth; an alias or an export-star line is not read. This refines the limit that only features.ts is read.
date: 2026-12-10
last-verified: 2026-12-10
---

# The judge precheck reads the flag constants that changed harness files import

Refines: [The judge precheck matches feature-flagged to code that reads a declared off flag through its exported constant](0210-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag-through-its-constant.md), and its limit that only `tools/kore/src/config/features.ts` is read. That record is accepted, so this is a new record.

## Context

Harness code names its flags through exported string constants in its own modules, such as `LIGHT_PATH_FLAG` in `tools/harness/src/judge/light-path.ts`, reached through domain barrels. The precheck read only `features.ts`, so a true harness flag read through its constant was refused.

## Decision

For `feature-flagged` and `none`, the precheck also collects a constant that a changed harness file imports by its own name from a module under `tools/harness/src/`, when that module exports it as a string constant at the merge base. A named re-export (`export { … } from`) passes the constant on, to a depth of three modules. An alias, an aliased re-export and an export-star line are not followed, so the match fails as a mismatch. A test or support file is not read, and a module absent at the merge base declares nothing. Any other read failure is rethrown, as the record it refines requires.

## Limits

- An alias is refused, not followed. One changed file's local name could match an unrelated file's identifier. The author imports the name unaliased.
- Reading a constant is not proof of gating. The judge reads the diff.
