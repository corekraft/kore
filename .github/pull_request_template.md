## Summary

<!--
What changed and how it was verified. Link the ticket with `Refs #<number>`.
Use `Closes #<number>` only when this merge itself delivers the outcome; an
outcome that needs a live or nightly run is closed by its recorded proof, not
by the merge ([An outcome issue closes on recorded proof, not on merge](../docs/decisions/0097-an-outcome-issue-closes-on-recorded-proof-not-on-merge.md)).
When unsure, use `Refs`.
-->

## Capability

<!--
Write the capability of the ticket on the line below, as `<domain>/<slug>`.
Developer tooling names a capability of the factory domain. Integration work of
a cross-domain product names `<product>/integration`. The capabilities are
listed in [factory capabilities](../docs/domains/factory/CAPABILITIES.md).
-->

Capability: <domain>/<slug>

## Safety pattern

<!--
Declare exactly one pattern on the `Safety pattern:` line below, and link the
idea it delivers. `harness judge precheck <pr>` fails before reading the diff
when the field is missing, repeated or unknown. Patterns (GLOSSARY.md, [Live proof gates activation, not merge](../docs/decisions/0077-live-proof-gates-activation-not-merge.md)):

- no-behaviour-change: nothing a user or cluster observes changes.
- feature-flagged: the change ships behind a flag that is off: a flag the diff
  adds to an environment overlay, or a declared flag its non-test source reads
  that is false wherever it is declared ([The judge precheck matches feature-flagged to code that reads a declared off flag](../docs/domains/factory/decisions/0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md)).
- dark-launched: the change is on only in `local`.
- branch-by-abstraction: the old path stays until the new one is proven.
- expand-contract: an additive step; the removal comes in a later PR.
  A contract step that removes lines also names its merged expand PR on an
  `Expand step: #<number>` line; its `Expand proof: #<number>` is recorded on the
  idea issue by a reviewer ([The judge precheck accepts a contract once its expand step is proven](../docs/domains/factory/decisions/0107-the-judge-precheck-accepts-a-contract-once-its-expand-step-is-proven.md)).
- activation: a flag turned on outside local is an activation, not a dark
  launch, and is declared as one ([the activation decision record](../docs/domains/factory/decisions/0242-a-flag-turned-on-outside-local-is-an-activation-the-judge-checks-with-its-proof.md)).
  Declare `Safety pattern: activation` with an `Idea:` line. The judge refuses it
  while the judge-activation flag is off in the local overlay. Each flag it turns
  on needs a confirmed outcome on the head, and a production overlay needs one
  `Decision: <comment URL>` line.
- staged-release: one release file under `infra/environments/nonprod/services`
  changes, and nothing else. The body names `Prod render: byte-identical` and
  `Revert: <that release file>` ([A nonprod release bump declares staged-release](../docs/decisions/0406-a-nonprod-release-bump-declares-staged-release.md)).
  The judge refuses it while the judge-staged-release flag is off in the local overlay.
- none: no pattern fits, and it is only for a revertable fix that its own test
  proves ([A change no pattern fits declares none, with one reason](../docs/decisions/0224-a-change-no-pattern-fits-declares-none-with-one-reason.md)). Its title is a fix title with no `!`, it closes at least one
  issue in this repository and every closed issue carries the `bug` label, and no
  added or copied file is other than a test or markdown. Declare `Safety pattern: none` with exactly one
  `Reason: <one sentence saying why no pattern fits>` line above the Safety
  pattern line. The judge refuses none while the judge-pattern-none flag is off.
  Do not declare a pattern you do not hold: say which one fits and why it does not.

A change that has an effect only on a first install, and that no flag can
hold declares expand-contract or branch-by-abstraction
([A first-install change that no flag can hold proves itself on an empty target](../docs/decisions/0248-a-first-install-change-that-no-flag-can-hold-proves-itself-on-an-empty-target.md)). It adds these two lines above the
`Safety pattern:` line:
  No flag: <one sentence that says why no flag can hold it>
  Live run: <URL of a comment on this pull request>
The comment names the full head commit SHA, the date and the environment,
each command with its exit code, and the check output. It holds no secret and
no host address. It also shows a check, made before the first command of the
run, that the target has no install of the part. Record each run, also a
failed run. A new head commit needs a new run, except when the new head does
not change the part or its install. Then the first run is still the proof.
The paths are the files and folders of the changed part and of each part that
installs before it, the files of each environment that the change alters, and
the code that installs these parts. Run
`git diff --name-only --no-renames <old head> <new head> -- <paths>`. If it
names no file, this case applies. If it names files, run
`mise run identity-check -- <old head> <new head> <files>` with these files;
each must show `identical`. Do not give a folder to `identity-check`. The new
comment names both head commit SHAs, the paths, the link to the run and the
output of each command.
-->

Safety pattern: <pattern>
Idea: <number or slug>
