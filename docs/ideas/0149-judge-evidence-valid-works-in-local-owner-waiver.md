---
summary: judge-evidence-valid works in local (owner waiver)
hypothesis: With judge-evidence-valid on in local, harness judge precheck adds an evidence-unproven finding when no named test in the Proof part fails at the merge base on an assertion, and marks the report evidenceReview; with it off the precheck is unchanged.
expected-outcome: A precheck of a PR whose Proof part proves nothing lists evidence-unproven and records an evidence.would-refuse event.
measurement: The owner waived the live run for judge-evidence-valid in local in https://github.com/corekraft/kore/issues/3039#issuecomment-7517953768; no live run was performed.
safety-pattern: feature-flagged
date: 2026-12-08
issue: https://github.com/corekraft/kore/issues/3907
outcome: confirmed
---

# Idea 0149: judge-evidence-valid works in local (owner waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: judge-evidence-valid
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/3039#issuecomment-7517953768
- Recorded: 2026-12-08

The owner waived live verification for judge-evidence-valid in local ("I waive local run so get it active", 2026-12-08) so the measurement on [The judge checks that a PR's evidence is valid, not only present](https://github.com/corekraft/kore/issues/3039) can start; it is harness-only with no cluster facet, and its unit specs on main, from [feat(harness): list evidence whose named tests do not prove the change behind judge-evidence-valid](https://github.com/corekraft/kore/pull/3903), cover it.
