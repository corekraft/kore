---
status: proposed
summary: Each stage records counts from platform evidence. An inconclusive comparison waits. A refuted verdict opens a return notice, and a return needs a return record. Production repeats the stages on its own records.
date: 2026-12-16
last-verified: 2026-12-16
---

# ADR 0288: A staged flag advances only on a stage record and a return needs a return record

Source: [Staged App Flags Plan § Step 4](../../../../infra/plans/25-staged-app-flags.md#step-4-stage-record-and-the-comparison)

Refines: [The platform turns an app flag on from evidence it collected itself](0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md) and [The platform turns an app flag on under a controlled rollout](0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md)

## Context

[The platform turns an app flag on from evidence it collected itself](0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md) uses only platform evidence. It refuses a series that an app pushes about itself. It says that after activation a regression only alerts.

A staged flag needs three things. It needs a proof for each stage. It needs a comparison with the users who did not get the feature. It needs a rule for a failed stage.

## Decision

Each stage writes a stage record of counts, never of identity. The delivery-loop command comments the verdict and the path of the record on the rollout ticket. That comment is the proof that the ticket holds. The platform works out the treated users from the flag key, the targeting key and the pinned document. It does not take them from what the app reports. An app event is diagnostic and never evidence.

A user is bad on a 5xx answer in the gateway logs. That count needs a per-user platform source. A flag evaluation error that the app reports can stop a stage and never advances one. A front-end error counts later, when the platform collects it. The control group entry of the glossary says what the stage 0 record is for.

The comparison uses rules by size. The hard rules apply at any size. There are three hard rules.

- An evaluation error of the kind `provider_fatal`, `parse_error` or `flag_not_found` on a treated user fails the stage. A failed first or third hard rule gives the stage the verdict refuted. The second hard rule never gives refuted.
- No data for a stage waits. A stage with no treated user has no data. At 7 days with no data the stage does not advance.
- A sample ratio mismatch fails the stage from the percentage stage on. The check is an exact binomial test at alpha 0.001 on the share of treated users against the named percentage. It needs at least 8 expected users in each group. With fewer users the check does not apply. The stage record names the check as "not testable", and the other rules decide the verdict.

The hard rules and a manual check of "0 bad of n" on platform traces decide stages 1 and 2. The statistical test decides only at the percentage stage, and only after a per-user platform source exists. The build writes its code after that source exists. Until that source exists, no flag advances from stage 3 to stage 4.

The statistical test has these starting values. They are not final decisions. Alpha is 0.05. From 30 treated and 30 control users, use a one-sided sequential test. From 30 treated users with fewer than 30 control users, and from 5 to 29 treated users, use a Fisher exact test. Below 5 treated users, use the manual check.

A stage lasts at least 24 hours and at most 7 days. An inconclusive result waits. At 7 days with no decision, the stage does not advance, and the delivery-loop command opens a ticket for the flag owner role. A new digest makes the earlier stage records invalid.

## The return rule

These terms have one meaning each in this rule.

- A return notice is an entry on the rollout ticket. It asks for a return.
- A return record is an entry on the rollout ticket. It records one return and its reason.
- A return entry is a line in the stage record. It names the return record and its reason.
- An enforcing return is a return that the delivery-loop command writes with no agent and no person.

The rule has these parts:

- A refuted verdict makes the delivery-loop command post a return notice and notify the flag owner role. The notice names the stage, the rule and the stage record.
- The treated users stay on the stage until a return record exists.
- A return needs a return record. The flag owner role or the platform agent writes it with `return <flag> --reason <text> [--to <stage>]`. The default is one stage back.
- The delivery-loop command never writes a return record. In version 1 it writes no enforcing return.
- The platform agent runs `return` on each return notice within 1 hour. The flag owner role may run it sooner. The advisor chose the 1 hour as a starting value. The owner did not. The measurement of Step 2 does not change it.
- A return notice that stays open after 1 hour raises a notify-only alert.
- After a return record exists, the delivery-loop command opens the state pull request for the earlier stage. It adds a return entry to the stage record. A return entry never changes a verdict and never deletes an earlier record.
- The option `--to 0` turns the flag off. Stage 0 is the state where every user and every anonymous caller reads off.
- While `hold all` stands, `return` refuses and the notice stays open. The owner returns by hand, because `hold all` Part B is not confirmed.
- A failed platform series for the treated stage writes a "would return" line on the rollout ticket. An absent series means wait.
- A later brief may add an enforcing return. It needs the owner's approval. It starts after at least 14 days and 5 stage runs in which the flag owner role marks no "would return" line as false. The advisor chose these numbers. The owner did not.
- The statistical test gives no verdict in version 1, so it opens no return notice. The owner decides that path later.

## The lines that this ADR replaces

This ADR replaces two lines of [The platform turns an app flag on from evidence it collected itself](0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md) for staged flags. The first says a regression after activation only alerts. The second sets the rule about app series.

It also replaces one line of [The platform turns an app flag on under a controlled rollout](0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md) for staged flags. That line says an inconclusive result calls the decider. For a staged flag an inconclusive result waits. A refuted result keeps its record and does not call the decider. It waits for a recorded retry, as the retry ADR says.

## Production

Production runs the same four stages. Each production stage needs a confirmed nonprod stage record for the same digest, and its own confirmed record in production.

Before the first production stage, a platform agent session records one start decision on the rollout ticket. The decision names the digest. It covers all stages of the flag in production. The decision has a line `Confirmed by:` with a login or a session that differs from the session that records the decision. For each production stage, the judge reads the confirmed nonprod record of the same stage and the same digest itself.

## Consequences

- The least time for one flag is 8 days: four stages of 24 hours on kore-nonprod, then four on kore-prod.
- A change of the pinned flagd-core version runs the old and the new version on shared vectors. A moved bucket fails the change unless an ADR accepts it.
- In version 1 the hard rules and a manual check of platform traces decide stages 1 and 2. A sign-in check adds to them in local, because no per-user platform series exists. The owner sees this in the stage record.
