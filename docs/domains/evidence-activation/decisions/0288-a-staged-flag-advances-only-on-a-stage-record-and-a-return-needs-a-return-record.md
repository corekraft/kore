---
status: accepted
summary: Each stage records counts from platform evidence in the flag service. The service refuses an advance without a confirmed record. An inconclusive comparison waits. A refuted verdict opens a return notice, and a return needs a return record. Production repeats the stages on its own records.
date: 2026-12-16
last-verified: 2026-12-19
---

# ADR 0288: A staged flag advances only on a stage record and a return needs a return record

Source: [Flag Service Plan § Step 9](../../../../infra/plans/25-flag-service.md#step-9-group-and-percentage-stages-stage-records-and-the-comparison)

Refines:

- [Feature flagging is a service with an API and database tables](../../app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md)
- [The platform turns an app flag on from evidence it collected itself](0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md)
- [The platform turns an app flag on under a controlled rollout](0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md)

Refined 2026-12-18 ([Make advance read the confirmed stage record and remove the inline proof](https://github.com/corekraft/kore/issues/6134)): Version 1 finds the record by flag, stage before and digest. It takes the newest record of that key, stored after the flag's last change of stage, and it must have the verdict confirmed. A change of the stage is a row of the table changes whose to_stage differs from its from_stage, such as declare, advance or return. A return makes each earlier record useless, so the flag needs a new record to advance again. The service compares the order of the rows in changes, not the time. It checks no run, because no document defines a run and the stage record has no run field; a later ADR may define one.

Refined 2026-12-18 ([Refuse a stage record whose verdict differs in the flag service](https://github.com/corekraft/kore/issues/6160#issuecomment-7832258275)): The record carries an optional list `evaluation_errors` of a group and a kind, with no identity. The recomputed verdict is a ceiling, and the service refuses a record more favourable than the ceiling with reason VERDICT_DIFFERS. A clean record may be confirmed, inconclusive or refuted. The field is optional and additive, so a caller that does not yet send it keeps the answer it had before. An absent evaluation_errors field means no errors reported, so the check is only as strong as the report of the caller. The service does not store the list and does not recompute rule 3 in version 1.

Refined 2026-12-18 ([Add the sample ratio check of hard rule 3 to the flag service](https://github.com/corekraft/kore/issues/6077#issuecomment-7832896173)): The service recomputes hard rule 3 from version 1 on. This line supersedes the clause "does not recompute rule 3 in version 1" of the line of 2026-12-18 that [Refuse a stage record whose verdict differs in the flag service](https://github.com/corekraft/kore/issues/6160#issuecomment-7832258275) adds, by addition. A failed sample ratio gives the ceiling refuted, and it can only lower the ceiling and never raise it. A result of "not testable" or "not applicable" leaves the ceiling as it is. The service stores no result and names the sample ratio in the detail of a refusal. A record with no treated user waits under rule 2 before rule 3 applies. The effect test of the decision (alpha 0.05, sequential, Fisher) still waits for the per-user platform source, because the sample ratio is the third hard rule and needs only the counts and the percentage.

## Context

[The platform turns an app flag on from evidence it collected itself](0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md) uses only platform evidence. It refuses a series that an app pushes about itself. It says that after activation a regression only alerts.

A staged flag needs three things. It needs a proof for each stage. It needs a comparison with the users who did not get the feature. It needs a rule for a failed stage.

## Decision

Each stage writes a stage record of counts, never of identity. The platform agent computes the verdict from platform evidence and posts the record to the flag service. The service stores it in the table `stage_records`. The platform agent comments the verdict and the record id on the rollout ticket. That comment is the proof that the ticket holds.

The service checks the stage record before it stores it. It checks the poster, the form, the stage, the digest and the three hard rules. It recomputes the verdict and refuses a record whose verdict differs. The service and the harness each implement the hard rules, and one shared vectors file tests both. The service cannot check that the counts are true. The platform agent owns that.

The platform takes the treated set from the read call of the flag service, which lists the audience and the percentage. It does not take the set from what the app reports. The service keeps no per-user evaluation log. An app event is diagnostic and never evidence.

Refined 2026-12-19 ([Capability request: a per-user platform source of measures for the treated and control comparison of staged app flags](https://github.com/corekraft/kore/issues/6155)). The read call of the flag service lists no audience and no percentage. The four counts of a stage record are the gap. The platform agent gives the four counts from its own platform evidence. The ticket [Add the harness command flag app stage-record](https://github.com/corekraft/kore/issues/6108) builds the command that posts them.

Refined 2026-12-19 ([Require evaluation_errors in the stage-records call of the flag service](https://github.com/corekraft/kore/issues/6561)): The field `evaluation_errors` of a stage record is now required. An absent `evaluation_errors` field gives the refusal FIELD_INVALID. An empty list `[]` means that the caller reports no errors. This line replaces three parts of the line of 2026-12-18: first, the phrase "an optional list", which becomes "a list". The second is "The field is optional and additive, so a caller that does not yet send it keeps the answer it had before." The third is "An absent evaluation_errors field means no errors reported, so the check is only as strong as the report of the caller."

A user is bad on a 5xx answer in the gateway logs. That count needs a per-user platform source. A flag evaluation error that the app reports can stop a stage and never advances one. A front-end error counts later, when the platform collects it. The control group entry of the glossary says what the stage 0 record is for.

The comparison uses rules by size. The hard rules apply at any size. There are three hard rules.

- An evaluation error of the kind `provider_fatal`, `parse_error` or `flag_not_found` on a treated user fails the stage. A failed first or third hard rule gives the stage the verdict refuted. The second hard rule never gives refuted.
- No data for a stage waits. A stage with no treated user has no data. At 7 days with no data the stage does not advance.
- A sample ratio mismatch fails the stage from the percentage stage on. The check is an exact binomial test at alpha 0.001 on the share of treated users against the named percentage. The test is two-sided, and a p value at or below alpha gives refuted. It needs at least 8 expected users in each group. With fewer users the check does not apply. The stage record names the check as "not testable", and the other rules decide the verdict.

The hard rules and a manual check of "0 bad of n" on platform traces decide stages 1 and 2. The statistical test decides only at the percentage stage, and only after a per-user platform source exists. The build writes its code after that source exists. Until that source exists, no flag advances from stage 3 to stage 4.

The statistical test has these starting values. They are not final decisions. Alpha is 0.05. From 30 treated and 30 control users, use a one-sided sequential test. From 30 treated users with fewer than 30 control users, and from 5 to 29 treated users, use a Fisher exact test. Below 5 treated users, use the manual check.

Refined 2026-12-19 ([A runtime proof from an agent sandbox proves each change and each activation stage, and a stage advances on it with no wait and no comparison](../../../decisions/0319-a-runtime-proof-from-an-agent-sandbox-proves-each-change-and-each-activation-stage-and-a-stage-advances-on-it-with-no-wait-and-no-comparison.md)): The verdict of a stage comes from its runtime proof. The 24-hour minimum ends, and the comparison of the treated users with the control group no longer holds an advance. Stage 4 does not wait for a per-user platform source. The hard rules, the sample ratio check and the statistical test no longer decide the verdict. The least time of 8 days for one flag ends. The 7-day maximum stays.

A stage lasts at least 24 hours and at most 7 days. An inconclusive result waits. At 7 days with no decision, the stage does not advance, and the platform agent opens a ticket for the flag owner role. The service refuses an `advance` with no confirmed record of the stage before, for the same run and the same digest. A new digest makes the earlier stage records invalid.

## The return rule

These terms have one meaning each in this rule.

- A return notice is a stage record with the verdict refuted that no later `return`, `undo` or `retry` change names. A view of the service lists each open notice.
- A return record is a row of kind `return` or `undo` in the table `changes`. It holds who, when, why and the stage.
- A return entry is the link from that row to the stage record that caused it. It is not a separate record.
- An enforcing return is a return that the service or a command writes with no agent and no person.

The rule has these parts:

- A refuted verdict opens a return notice. The platform agent mirrors the notice to the rollout ticket and notifies the flag owner role. The notice names the stage, the rule and the stage record.
- The treated users stay on the stage until a return record exists.
- A return needs a return record. The flag owner role, an operator or the platform agent calls `return` with a reason and, optionally, a `to_stage`. The default is one stage back.
- The service never writes a return record by itself. In version 1 no code path writes an enforcing return.
- The platform agent calls `return` on each return notice within 1 hour. The flag owner role may call it sooner. The advisor chose the 1 hour as a starting value. The owner did not.
- A return notice that stays open after 1 hour raises a notify-only alert.
- A return needs no proof. A hold of any kind never blocks it. A stale or unreadable hold never blocks it.
- A return never changes a verdict and never deletes an earlier record.
- The option `to_stage` 0 turns the flag off. Stage 0 is the state where every user and every anonymous caller reads off.
- `hold all` does not block `return`. The owner said "yes agents can turn feature back on and off". So an agent may turn a feature off and step it back while `hold all` stands.
- [The hold ADR](../../factory/decisions/0289-a-hold-stops-a-staged-flag-s-advance-and-hold-all-lets-an-agent-turn-a-feature-off-and-back-on-up-to-its-start-stage.md) sets the turn-on.
- A failed platform series for the treated stage writes a "would return" line on the rollout ticket. An absent series means wait.
- A later brief may add an enforcing return. It needs the owner's approval. It starts after at least 14 days and 5 stage runs in which the flag owner role marks no "would return" line as false. The advisor chose these numbers. The owner did not.
- The statistical test gives no verdict in version 1, so it opens no return notice. The owner decides that path later.

## The lines that this ADR replaces

This ADR replaces two lines of [The platform turns an app flag on from evidence it collected itself](0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md) for staged flags. The first says a regression after activation only alerts. The second sets the rule about app series.

It also replaces one line of [The platform turns an app flag on under a controlled rollout](0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md) for staged flags. That line says an inconclusive result calls the decider. For a staged flag an inconclusive result waits. A refuted result keeps its record and does not call the decider. It waits for a recorded retry, as the retry ADR says.

## Production

Production runs the same four stages. Each production stage needs a confirmed nonprod stage record for the same digest, and its own confirmed record in production.

One flag service runs in each environment. The production service cannot read the database of kore-nonprod. Each production stage record carries the hash of the confirmed nonprod record of the same stage and the same digest. The production service refuses a record with no such hash.

Before the first production stage, a platform agent session records one start decision on the rollout ticket. The decision names the digest. It covers all stages of the flag in production. The decision has a line `Confirmed by:` with a login or a session that differs from the session that records the decision. The production service refuses an `advance` when the confirmer equals the recorder.

## Consequences

- The least time for one flag is 8 days: four stages of 24 hours on kore-nonprod, then four on kore-prod.
- A change of the bucket hash runs the old and the new hash on the shared vectors file. A moved bucket fails the change unless an ADR accepts it.
- In version 1 the hard rules and a manual check of platform traces decide stages 1 and 2. A sign-in check adds to them in local, because no per-user platform series exists. The owner sees this in the stage record.
