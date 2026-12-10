---
status: accepted
summary: The judge precheck also reads a flag constant that a changed harness file imports from a harness module, following named re-exports through a barrel to a fixed depth; an aliased import, an export-star line and an undeclared name are not read. This refines the limit that only features.ts is read.
date: 2026-12-10
last-verified: 2026-12-10
---

# The judge precheck reads the flag constants that changed harness files import

Refines: [The judge precheck matches feature-flagged to code that reads a declared off flag through its exported constant](0210-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag-through-its-constant.md), and its limit that only `tools/kore/src/config/features.ts` is read. That record is accepted, so this refinement is a new record rather than an edit to it.

## Context

Harness code names its flags through exported string constants in its own modules, such as `LIGHT_PATH_FLAG` in `tools/harness/src/judge/light-path.ts`, and reaches them through domain barrels. The precheck read only `features.ts`, so a change that reads a true harness flag through its constant was refused as an undeclared read.

## Decision

For `feature-flagged` and `none`, the precheck also collects the constants that a changed harness file imports.

1. A named import from a module under `tools/harness/src/` counts when that module exports the name as a string constant at the merge base.
2. A named re-export line (`export { … } from`) passes the constant on. The precheck follows re-exports to a depth of three modules, so a barrel that re-exports itself ends.
3. An aliased import, an aliased re-export and an export-star line are not read. The name is then not collected, so the match fails as a mismatch.
4. A test, spec or support file is not read, and an import that leaves `tools/harness/src/` is not read.
5. A module absent at the merge base declares nothing. Any other read failure is rethrown, so a rate limit is never read as no constant.

## Limits

- An alias is not followed. One changed file's local name could match an unrelated file's identifier, so the pre-check refuses the alias instead. The author imports the name unaliased to be read.
- Reading a constant is not proof of gating. As the record it refines says, the judge reads the diff.
