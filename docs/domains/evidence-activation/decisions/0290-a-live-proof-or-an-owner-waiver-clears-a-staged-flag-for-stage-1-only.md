---
status: accepted
summary: A live run on kore-nonprod clears stage 1 on kore-nonprod only. It never clears a stage in kore-prod or a later stage.
date: 2026-12-16
last-verified: 2026-12-16
---

# ADR 0290: A live proof or an owner waiver clears a staged flag for stage 1 only

Source: [Flag Service Plan § Step 11](../../../../infra/plans/25-flag-service.md#step-11-nonprod-live-proof-with-a-test-user)

Refines: [Feature flagging is a service with an API and database tables](../../app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md) and [A live proof on kore-nonprod clears the same flag for kore-prod](0268-a-live-proof-on-kore-nonprod-clears-the-same-flag-for-kore-prod.md)

## Context

Two ADRs clear one flag in more than one environment from one proof. They are [A live proof on kore-nonprod clears the same flag for kore-prod](0268-a-live-proof-on-kore-nonprod-clears-the-same-flag-for-kore-prod.md) and [Local proof clears a flag for every non-local environment](0188-local-proof-clears-a-flag-for-every-non-local-environment.md).

The 2026-11-23 refinement of [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md) keeps a live run and an owner waiver valid for an app flag. Without a note, a live run on kore-nonprod could clear production for a staged flag and skip its stages.

## Decision

For a staged flag, a live run on kore-nonprod clears stage 1 on kore-nonprod only. It never clears a stage in kore-prod. It never clears stage 2 or a later stage. An owner waiver does not skip a stage. A local proof clears a staged flag in local only.

The production stages need their own records, and a confirmed nonprod record for the same digest. Three ADRs keep their words for flags that are not staged:

- [A live proof on kore-nonprod clears the same flag for kore-prod](0268-a-live-proof-on-kore-nonprod-clears-the-same-flag-for-kore-prod.md)
- [Local proof clears a flag for every non-local environment](0188-local-proof-clears-a-flag-for-every-non-local-environment.md)
- [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md)

This ADR adds the rules above to them as notes for staged flags.

## Consequences

- The flag service enforces this rule. It refuses an `advance` to stage 1 without a stage record whose source is `live-run` or `owner-waiver`. It refuses a record for another environment or digest.
- The live run of stage 1 on kore-nonprod uses a temporary test user. The owner's words are "yes agents can use a temp user". [The plan](../../../../infra/plans/25-flag-service.md#the-test-user) holds the rules, and `undercurrent-lead` builds the mechanism.
- The service refuses a test-user audience entry in production with `TEST_USER_IN_PROD`. A production named user needs a production sign-in account. That stage stays off until the owner answers the standing-account question.
- The notes land in the same pull request, before any code activates a staged flag.
