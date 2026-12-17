---
status: accepted
scope: platform
summary: Refines "Live proof gates activation, not merge" and "The delivery loop improves itself inside an owner charter" rule 6. A pull request that no safety pattern fits declares Safety pattern none with one Reason line. None is a routed rule, not a sixth pattern: the judge matches it only for a revertable fix that its own test proves, behind the judge-pattern-none flag, which stays off until a recorded outcome.
date: 2026-12-06
last-verified: 2026-12-06
---

# ADR 0224: A change no pattern fits declares none, with one reason

Refines: [Live proof gates activation, not merge](0077-live-proof-gates-activation-not-merge.md) and
[The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md),
rule 6 (Merge).

## Status

The advisor accepted this decision on #3449 and #3411 (`decide-pattern-3411-3449`). [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) rule 4 applies: the loop changes its own process. So the change is a harness idea with a primary metric and a window. A challenger on a different model than its author reviews it before it merges. The flag it adds stays off until its recorded outcome.

## Context

A safety pattern is a safety claim. [Live proof gates activation, not merge](0077-live-proof-gates-activation-not-merge.md) names five patterns. Each one says why a change is safe to land:

- nothing observable changes;
- it ships behind a flag that is off;
- it runs only in local;
- the old path stays;
- it is an additive step.

A plain bug fix in the judge's own parser fits none of them. The declaration still asked for one. So the writer declared the nearest pattern. The body said that it did not hold.
#3411 reported it. #3449 widened it to any change with no truthful pattern. #3444 was a second case. The judge sent back each such pull request for `pattern-mismatch`, or merged it on the low-risk route at a pinned head.

A false declaration is the worst outcome here: the judge checks a claim that
is not true, and the record says the claim held. A pattern is therefore not
the right place for "none of them".

## Decision

1. **none is a declared value, not a pattern.** `Safety pattern: none` is a
   sixth value a pull request may declare. It is not one of the five patterns. A pattern is a safety claim. None is the lack of one. The judge gives none its own explicit rule and never a pattern match.
2. **none needs one Reason line.** The body carries exactly one
   `Reason: <one sentence>` line that says why no pattern fits. The judge refuses a blank Reason, two Reason lines, or more than one sentence. The Reason line goes
   above the `Safety pattern:` line, which stays the last line. `Idea:` stays
   optional. The judge refuses `Expand step:` for none, as for every pattern but expand-contract.
3. **The judge matches none only for a revertable fix that its test proves.**
   The diff must hold all eight of these conditions. The judge names each failure
   in the pattern mismatch. The judge refuses a value that is missing or unreadable:
   - it adds or reads no flag that is on outside `local`, since a flag on outside local is an activation;
   - it touches no charter file of [The owner keeps only money](0222-the-owner-keeps-only-money.md) rule 5: [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md), [The owner keeps only money](0222-the-owner-keeps-only-money.md),
     `tools/harness/src/decision/reserved.ts`,
     `tools/harness/src/decision/hard-limits.ts` and the charter gate;
   - it is not cluster-facing. A path under `apps/`, `infra/`, `catalog/` or a
     chart counts, by its path or its old path. Exempt test, doc and tooling
     paths do not count;
   - it carries a test change. The Evidence section's Proof part shows a test that fails at the merge base for this head. So the test proves the change;
   - it is revertable by `git revert`, and it acts nowhere outside the repository.
     It touches no workflow under `.github/` and no loop configuration under
     `.claude/`. It touches no `infra/` path and no SQL or migration file. Each
     check reads both the path and the old path;
   - its title matches `^fix(\([^)]*\))?:` and has no `!` before the colon;
   - it closes at least one issue in its own repository, and every issue it
     closes carries the label `bug`;
   - every changed file is one the rule can read (see the note below), and no file that is neither a test file (`*.spec.*` or `*.test.*`) nor markdown outside the prompt paths is added, copied or renamed.
     The existing checks still apply: a green full run for the head, current
     evidence, and the reviewers the precheck names. A change that fails any of
     them keeps its pattern mismatch and stays with the judge. These conditions
     narrow the rule; they do not prove intent. The judge still sends back a diff
     that adds behaviour the closed bug issue does not describe.
4. **The unverified line for none** reads `no safety pattern declared; revertable
fix proven by its test`. The live-run line does not apply, since none is never
   cluster-facing.
5. **A flag gates the value.** `infra/catalog/flags.yaml` declares the harness flag `judge-pattern-none`, which applies to `local`. The flag is off in every overlay.

   While it is off, `none` is an unknown pattern. The precheck refuses it. `harness pr open --pattern none` refuses it, and `harness judge declaration` refuses it. Each refusal gives the unknown-pattern message.

   The judge reads the flag from the local overlay of the main checkout. It reads the flag only for a body that declares none, so no other pull request reads it.

6. **Record friction from the first run.**

   The precheck appends a `declaration.audited` ledger event for each friction it finds. It records each friction once per pull request and label.

   The body must read as a valid declaration. The two events are `none-declared`, when the body declares none, and `pattern-false`, when its visible text says the declared pattern does not hold. While the flag is off, the precheck refuses a body that declares none before this step. So the precheck records only `pattern-false` for it. The precheck counts the nearest pattern a writer declares from the first run.

7. **Measurement, a replay before activation, and turn-off rules after it.**
   The harness idea that carries this change names:
   - the primary metric: pull requests sent back for `pattern-mismatch` whose
     body says the declared pattern is false, per 14 days, with the target 0;
   - the guard: the revert rate within 7 days of none-declared merges. It must be no higher than the rate of other merged pull requests. The goal must not get worse;
   - the replay before activation:
     - the built rule runs over at least the last 300 merged pull requests, with
       all eight conditions and whatever pattern each one declared;
     - a challenger on a different model than the rule's author reads every
       match. It labels each match fix or new behaviour, from the diff and the
       closed issue;
     - a pass has at least 3 matches, none labelled new behaviour, and none
       undone by a revert;
     - with fewer than 3 matches, the range widens. The mark does not drop, and
       no `bug` label goes onto a past issue to make a match;
     - a failed replay keeps the flag off until the rule changes, and then the
       whole replay runs again;
     - a pass is the live-run verification of `judge-pattern-none` in `local`.
       `harness flag activate` then turns the flag on. Activation is not part of
       this change;
   - the turn-off rules after activation:
     - the flag turns off at the first none-declared merge that a revert undoes
       within 7 days, or that adds new behaviour;
     - at 10 none-declared merges or 14 days after activation, whichever comes
       first, a challenger reads every none-declared merge the same way and
       records the result;
     - with no recorded read 21 days after activation, the flag turns off;
     - read the primary metric 14 days after activation.
8. **A challenger checks it before it merges.** A session on a different model
   than the author's reviews the pull request before merge, under [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md) rule 4. The change is in the repository. `git revert` undoes it, and it spends no money. So it is not a one-way door and not a charter change under [The owner keeps only money](0222-the-owner-keeps-only-money.md).

## Amendment: why decisions 3 and 7 changed

Decision 7's window could never complete. It counted none-declared merges
after the flag was on, but decision 5 refuses none while the flag is off. No
none-declared merge can exist before activation, so the count never reaches 10.
The replay before activation and the turn-off rules in decision 7 replace the
window.

Decision 3 gains three conditions: the title, the closed bug issue and the
added or copied file. The five earlier conditions did not tell a fix from new
behaviour. Each path check now reads the path a rename came from as well as the
new path. The judge refuses a missing or unreadable value, and it names each
failure.

## Sentences this ADR refines

- [Live proof gates activation, not merge](0077-live-proof-gates-activation-not-merge.md), the declaration: "the Safety pattern field holds one of the five".
  The field now holds one of the five patterns or none, with its Reason line.
  The five patterns and their meanings stay the same.
- [The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md), rule 6: a change the judge approves merges without the owner. For none, the judge's approval follows the rule in decision 3 above, not a pattern match. The charter rule covers the same files as [The owner keeps only money](0222-the-owner-keeps-only-money.md) rule 5.

## Consequences

- A plain fix declares `none` with a sentence instead of a false pattern. The body no longer asks the judge to match a claim the writer does not hold.
- The judge carries one more rule, and the eight conditions are its whole
  content. A change that meets them merges like any other approved change. A change that misses any condition stays with the judge, which names the failure.
- Until `judge-pattern-none` turns on, the judge refuses none. A writer who declares it gets the unknown-pattern message and the same behaviour as today. As decision 6 says, the precheck records only `pattern-false` for it.
  It records no `none-declared` event for a refused none.
- The pull request template and the glossary name the sixth value.

## Note 2026-12-07: the gaps in the none rule close before the flag turns on

Recorded under [Close the gaps in the none rule before judge-pattern-none turns on](https://github.com/corekraft/kore/issues/3650). Reviews of [match none only for a fix that closes a bug issue](https://github.com/corekraft/kore/pull/3625) found six gaps. This note closes them. It does not turn the flag on.

- **The judge checks behaviour, not only paths.** The judge definition sends back a `none` diff that adds behaviour the closed bug issue does not describe, even when every path check passes (decision 3).
- **Only a file the rule can read passes.** The rule reads a TypeScript or JavaScript file, and markdown outside the prompt paths: `.claude/`, `skills/`, `docs/agents/`, and any `CLAUDE.md` or `AGENTS.md`. Any other changed file, such as a shell file, a hook file with no extension, a task file, a configuration file or a prompt file, is named as unreadable, whatever its status: added, modified, renamed or deleted (decision 3).
- **A file that is added, copied or renamed must be a test or markdown outside the prompt paths.** A rename is checked by its old path and its new path. So a rename into a prompt path, and a rename of a test or markdown file into a source file, are named as added source files. A pure move of a source file is named too, since the rule cannot tell a move from a new file (decision 3).
- **Tooling that acts outside the repository fails the path checks.** A TypeScript or JavaScript file whose added lines start a process, call the network, read the home directory (through `homedir()`, `process.env.HOME` or a `~/` path), call a bare `exec`, or call the runner, the gh helper or the api reader, is named in the external paths. The rule checks the added lines only. A changed line that names none of these calls, such as a continuation line in an existing call's argument list, is not matched. A shell file reaches this check no longer: it is named as unreadable.
- **A missing flag source is a refusal.** A flag constants file that cannot be read is named as unreadable, and the none rule refuses it. It never reads as a file that sets no flags (decision 5). An overlay with no `features` map still declares no flag on, as it did before this note.
- **The replay reads every closed issue, and a failed read stops it.** `harness judge replay-none --labels <file>` throws when a closed issue cannot be read, or when the closing references cannot be read. It then records nothing, so a failed read never reads as no match.
- **The replay finds the reverts the harness writes.** A revert titled `revert(harness): undo refuted idea <n> (#<pr>)` names the pull request it undoes. A git revert whose subject quotes the title of a merged pull request names it too.
- **The replay runs the bundle's rule, and the activation checks the record.** `harness judge replay-none` runs the built rule over the last 300 merged pull requests and records the verdict and a hash in `.kore/judge/none-replay.json`. The hash covers every non-test TypeScript file in `tools/harness/src/judge/`, the folder the rule lives in, not a fixed list. The replay refuses when the checkout's judge sources differ from the sources the built bundle was made from, so it records the rule that ran. Turning `judge-pattern-none` on in local refuses until a pass is recorded under the current hash, so a change to any of those sources voids the pass. The check runs at activation only; a change made after the flag is on is not checked again.

**Who turns the flag off.** The judge turns `judge-pattern-none` off. When a turn-off rule in decision 7 fires, the judge decides the turn-off and names a writer to open the pull request that sets the flag to `false` in the local overlay. The judge then approves and merges that pull request under the usual rules. The judge does not edit files itself, so the writer carries out the change. The owner does not turn it off, since the owner keeps only money ([The owner keeps only money](0222-the-owner-keeps-only-money.md)).

**What is still open.** The replay has not run over live history. Its match labels come from a challenger, after the run. A revert counts only when it merged inside the same window. The activation checks the recorded verdict; it does not check that the labels are right.

## Note 2026-12-08: the replay passed, and the judge makes two more checks

The [replay passed](https://github.com/corekraft/kore/issues/3650#issuecomment-7522459828) over the last 600 merged pull requests, with four matches. It showed two limits of the rule. The judge definition now tells the judge to check both for each `none` declaration.

- **A flaky test can count as a proof.** One match is [name the hostname claims by label in the judge spec](https://github.com/corekraft/kore/pull/3316). At its merge base, only an unrelated timing test fails. The judge sends back such a `none` declaration.
- **The words "does not close" count as a closing link.** One match is [group stalled-pane checks by session and pane once](https://github.com/corekraft/kore/pull/2775). Its body has those words before an issue number, and GitHub closed that issue. The judge sends back a `none` declaration whose body does not mean to close the issue.

## Note 2026-12-13: the principle files are a prompt path

The full text of each rule in `AGENTS.md` moved to `docs/principles/`, one file per rule, with an index per section; `AGENTS.md` keeps only an index of those sections. A change to a rule file changes the rules as a change to `AGENTS.md` does. So `docs/principles/` joins the prompt paths: `.claude/`, `skills/`, `docs/agents/`, `docs/principles/`, and any `CLAUDE.md` or `AGENTS.md`. The none rule names a changed file under it as unreadable, and the light path's protected list holds `docs/principles/**`.
