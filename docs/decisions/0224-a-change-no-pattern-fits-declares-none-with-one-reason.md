---
status: accepted
scope: platform
summary: Refines ADR 0077 and ADR 0215 rule 6. A pull request that no safety pattern fits declares Safety pattern none with one Reason line. None is a routed rule, not a sixth pattern: the judge matches it only for a revertable fix that its own test proves, behind the judge-pattern-none flag, which stays off until a recorded outcome.
date: 2026-12-06
last-verified: 2026-12-06
---

# ADR 0224: A change no pattern fits declares none, with one reason

Refines: [ADR 0077](0077-live-proof-gates-activation-not-merge.md) and
[ADR 0215](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md),
rule 6 (Merge).

## Status

Accepted by the advisor decision on #3449 and #3411 (`decide-pattern-3411-3449`),
under ADR 0215 rule 4: the loop changes its own process, so the change is a
harness idea with a primary metric and a window, and a challenger on a
different model than its author runs before it merges. The flag it adds stays
off until its recorded outcome.

## Context

A safety pattern is a safety claim. The five patterns in ADR 0077 each say why
a change is safe to land: nothing observable changes, it ships behind a flag
that is off, it runs only in local, the old path stays, or it is an additive
step. A plain bug fix in the judge's own parser fits none of them, yet the
declaration asked for one, so the writer declared the nearest pattern and
said in the body that it did not hold. #3411 reported it, #3449 widened it to
any change with no truthful pattern, and #3444 was a second instance. Each
such pull request was sent back for `pattern-mismatch`, or merged on the
low-risk route at a pinned head.

A false declaration is the worst outcome here: the judge checks a claim that
is not true, and the record says the claim held. A pattern is therefore not
the right place for "none of them".

## Decision

1. **none is a declared value, not a pattern.** `Safety pattern: none` is a
   sixth value a pull request may declare. It is not added to the five
   patterns: a pattern is a safety claim, and none is the lack of one. The
   judge gives none its own explicit rule and never a pattern match.
2. **none needs one Reason line.** The body carries exactly one
   `Reason: <one sentence>` line that says why no pattern fits. A blank Reason,
   two Reason lines or more than one sentence is refused. The Reason line goes
   above the `Safety pattern:` line, which stays the last line. `Idea:` stays
   optional. `Expand step:` is refused for none, as for every pattern but
   expand-contract.
3. **The judge matches none only for a revertable fix that its test proves.**
   The diff must hold all eight of these conditions. The judge names each failure
   in the pattern mismatch. The judge refuses a value that is missing or unreadable:
   - it adds or reads no flag that is turned on outside `local`, since a flag
     turned on outside local is an activation;
   - it touches no charter file of ADR 0222 rule 5: ADR 0215, ADR 0222,
     `tools/harness/src/decision/reserved.ts`,
     `tools/harness/src/decision/hard-limits.ts` and the charter gate;
   - it is not cluster-facing. A path under `apps/`, `infra/`, `catalog/` or a
     chart counts, by its path or its old path. Exempt test, doc and tooling
     paths do not count;
   - it carries a test change, and the Evidence section's Proof part shows a
     test that fails at the merge base for this head, so the test proves the
     change;
   - it is revertable by `git revert`, and it acts nowhere outside the repository.
     It touches no workflow under `.github/` and no loop configuration under
     `.claude/`. It touches no `infra/` path and no SQL or migration file. Each
     check reads both the path and the old path;
   - its title matches `^fix(\([^)]*\))?:` and has no `!` before the colon;
   - it closes at least one issue in its own repository, and every issue it
     closes carries the label `bug`;
   - no file that is neither a test file (`*.spec.*` or `*.test.*`) nor a `.md`
     file has change status added or copied.
     The existing checks still apply: a green full run for the head, current
     evidence, and the reviewers the precheck names. A change that fails any of
     them keeps its pattern mismatch and stays with the judge. These conditions
     narrow the rule; they do not prove intent. The judge still sends back a diff
     that adds behaviour the closed bug issue does not describe.
4. **The unverified line for none** reads `no safety pattern declared; revertable
fix proven by its test`. The live-run line does not apply, since none is never
   cluster-facing.
5. **A flag gates the value.** The harness flag `judge-pattern-none` is declared
   in `infra/catalog/flags.yaml` as a harness flag that applies to `local`, and
   it is off in every overlay. While it is off, `none` is an unknown pattern:
   the precheck refuses it, `harness pr open --pattern none` refuses it, and
   `harness judge declaration` refuses it, each with the unknown-pattern
   message. The flag is read from the local overlay of the main checkout, and
   only for a body that declares none, so no other pull request reads it.
6. **Friction is recorded from the first run.** The precheck appends a
   `declaration.audited` ledger event for each friction it finds in a body it
   reads as a valid declaration, once per pull request and label:
   `none-declared` when the body declares none, and `pattern-false` when its
   visible text says the declared pattern does not hold. While the flag is off, a
   body that declares none is refused before this step, so only `pattern-false`
   is recorded for it; the nearest pattern a writer declares is counted from the
   first run.
7. **Measurement, a replay before activation, and turn-off rules after it.**
   The harness idea that carries this change names:
   - the primary metric: pull requests sent back for `pattern-mismatch` whose
     body says the declared pattern is false, per 14 days, with the target 0;
   - the guard: the revert rate within 7 days of none-declared merges, which
     must be no higher than the rate of other merged pull requests, and the
     goal must not get worse;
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
   than the author's reviews the pull request before merge, under ADR 0215 rule 4. The change is in the repository and `git revert` undoes it, and it spends no
   money, so it is not a one-way door and not a charter change under ADR 0222.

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

- ADR 0077, the declaration: "the Safety pattern field holds one of the five".
  The field now holds one of the five patterns or none, with its Reason line.
  The five patterns and their meaning are unchanged.
- ADR 0215, rule 6: a change the judge approves merges without the owner. For
  none, the judge's approval is the rule in decision 3 above, not a pattern
  match, and the charter rule covers the same files as ADR 0222 rule 5.

## Consequences

- A plain fix declares `none` with a sentence instead of a false pattern, and
  the body no longer asks the judge to match a claim the writer does not hold.
- The judge carries one more rule, and the eight conditions are its whole
  content. A change that meets them merges like any other approved change; one
  that misses any stays with the judge and is named.
- Until `judge-pattern-none` is turned on, none is refused, so a writer who
  declares it gets the unknown-pattern message and the same behaviour as
  today. As decision 6 says, the precheck records only `pattern-false` for it.
  It records no `none-declared` event for a refused none.
- The pull request template and the glossary name the sixth value.
