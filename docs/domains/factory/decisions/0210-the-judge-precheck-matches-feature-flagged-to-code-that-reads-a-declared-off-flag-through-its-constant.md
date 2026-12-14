---
status: accepted
summary: A diff that adds no overlay flag also matches feature-flagged when its non-test source uses, as a whole identifier, a constant that tools/kore/src/config/features.ts exports under a declared off flag's name; this refines "The judge precheck matches feature-flagged to code that reads a declared off flag"'s rule 3 and its limit on quoted names, and names the fail-closed cases and what the match does not prove.
date: 2026-12-02
last-verified: 2026-12-02
---

# ADR 0210: The judge precheck matches feature-flagged to code that reads a declared off flag through its exported constant

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 5](../../../../infra/plans/11-agent-delivery-loop.md#step-5-judge-and-merge)

Refines: [The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md), its rule 3 and its limit on quoted names. [The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md) is accepted, so this refinement is a new record rather than an edit to it. The patterns are declared by [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md).

## Context

[The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md) matches a diff whose non-test source quotes a declared off flag's name. The
repository names its flags through exported constants instead. `tools/kore/src/config/features.ts`
declares `registryPruneFlag = "registry-tag-pruning"`, and code reads that flag as
`featureEnabled(environment, registryPruneFlag)`, so the source never quotes the
name. The precheck reported `pattern mismatch: feature-flagged, but the diff adds no
flag that is off and reads no declared flag` for a change that builds dark behind a
flag declared off in every overlay. PR #3103 is parked on that mismatch, behind #2502.

## Decision

For `feature-flagged` only, [The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md)'s rule 3 also counts a constant. When the diff
adds no overlay flag line, the precheck reads `tools/kore/src/config/features.ts` at
the merge base, the same base the overlays are read at, and an added line of non-test
source that uses one of its constants as a whole identifier reads the flag that
constant holds. [The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md)'s rules 1, 2 and 4 are unchanged, and so is the exclusion of
test support.

1. **A constant is an exported string.** A constant is a line that starts `export const`,
   names the constant, takes an optional `: string` annotation, and assigns a string
   literal quoted with `"`, `'` or a backtick, all on that line. A non-exported
   declaration, a non-string value, a function and a value that spans lines are not constants.
2. **The use is a whole identifier.** The added line holds the constant's name with no
   identifier character on either side: a letter, a digit, `_` or `$`. A name inside
   another identifier does not count, as [The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md) already states for quoted names.
3. **The constant reads only the flag it holds.** A constant counts for the flag its
   literal names. That flag must be declared by a base overlay and meet [The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md)'s
   rule 4: false wherever it is declared.
4. **Fail closed.** When features.ts is missing at the base, `gh` reports a 404 and the
   precheck reads no constant, so the match fails as a mismatch. Any other failure, such
   as an auth, rate-limit or network failure, is rethrown and never read as no constant,
   so its cause reaches the reader rather than a mismatch. A file that declares no matching
   constant gives no match. Every fail-closed case in [The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md) still applies.

The hint names the flags read, as `existingFlags`, whether they are read by a quoted
name or through a constant. The precheck still lists `gating not verified` for the judge.

## Limits

- **Reading a constant is not proof of gating.** As [The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md) says, the match shows the
  source reads a flag declared off. It does not show the new code sits behind a branch
  on it; the judge reads the diff.
- **Only features.ts is read.** A constant declared in another module, or one that
  re-exports a constant under another name, is not read. The source must use a name
  the base features.ts declares as an exported string.
- **A constant that holds the wrong flag still matches.** The precheck reads the constant
  as the flag its literal names. It does not check that the source uses the constant
  for that flag's branch.
- **No merge permission and no flag turned on.** The match grants no merge. Only
  `harness flag activate` turns a flag on, after a recorded live-run outcome ([Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md)).

## Consequences

- [The judge precheck matches feature-flagged to code that reads a declared off flag](0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md)'s limit that a bare identifier is not read as a flag no longer holds for a
  constant that features.ts exports: rule 2 above reads the identifier, and the quoted
  name in that constant's declaration is not needed.
- PR #3103 reads its flag through a constant of features.ts, so it matches once this lands.
- Each `feature-flagged` precheck reads one more file, features.ts at the merge base,
  and one more merge-base lookup.
