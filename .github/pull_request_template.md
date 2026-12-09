## Summary

<!--
What changed and how it was verified. Link the ticket with `Refs #<number>`.
Use `Closes #<number>` only when this merge itself delivers the outcome; an
outcome that needs a live or nightly run is closed by its recorded proof, not
by the merge (ADR 0097).
When unsure, use `Refs`.
-->

## Safety pattern

<!--
Declare exactly one pattern on the `Safety pattern:` line below, and link the
idea it delivers. `harness judge precheck <pr>` fails before reading the diff
when the field is missing, repeated or unknown. Patterns (GLOSSARY.md, ADR 0077):

- no-behaviour-change: nothing a user or cluster observes changes.
- feature-flagged: the change ships behind a flag that is off: a flag the diff
  adds to an environment overlay, or a declared flag its non-test source reads
  that is false wherever it is declared (ADR 0209).
- dark-launched: the change is on only in `local`.
- branch-by-abstraction: the old path stays until the new one is proven.
- expand-contract: an additive step; the removal comes in a later PR.
  A contract step that removes lines also names its merged expand PR on an
  `Expand step: #<number>` line; its `Expand proof: #<number>` is recorded on the
  idea issue by a reviewer (ADR 0107).
- activation: a flag turned on outside local is an activation, not a dark
  launch, and is declared as one ([the activation decision record](../docs/domains/factory/decisions/0238-a-flag-turned-on-outside-local-is-an-activation-the-judge-checks-with-its-proof.md)).
  Declare `Safety pattern: activation` with an `Idea:` line. The judge refuses it
  while the judge-activation flag is off in the local overlay. Each flag it turns
  on needs a confirmed outcome on the head, and a production overlay needs one
  `Decision: <comment URL>` line.
- none: no pattern fits, and it is only for a revertable fix that its own test
  proves (ADR 0224). Its title is a fix title with no `!`, it closes at least one
  issue in this repository and every closed issue carries the `bug` label, and no
  added or copied file is other than a test or markdown. Declare `Safety pattern: none` with exactly one
  `Reason: <one sentence saying why no pattern fits>` line above the Safety
  pattern line. The judge refuses none while the judge-pattern-none flag is off.
  Do not declare a pattern you do not hold: say which one fits and why it does not.
-->

Safety pattern: <pattern>
Idea: <number or slug>
