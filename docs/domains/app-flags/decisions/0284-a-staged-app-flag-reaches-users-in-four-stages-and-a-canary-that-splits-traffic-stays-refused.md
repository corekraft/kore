---
status: accepted
summary: A staged flag has four stages that each last at least 24 hours. A percentage by user hash is not a traffic split, so the canary refusal stands.
date: 2026-12-16
last-verified: 2026-12-19
---

# ADR 0284: A staged app flag reaches users in four stages and a canary that splits traffic stays refused

Source: [Flag Service Plan § Step 9](../../../../infra/plans/25-flag-service.md#step-9-group-and-percentage-stages-stage-records-and-the-comparison)

Refines: [An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md)

## Context

[An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md) limits a flag to a boolean for a whole app. It refuses a percentage, a cohort and per-user targeting, and it refuses a canary that splits traffic. The owner set a new target on 2026-12-14. A feature turns on for one named user, a named group, a percentage of users and all users, each stage on proof.

## Decision

An app can declare a flag as staged. A staged flag has four stages in this order: one named user, one named group, a percentage of users and all users. The manifest declares the kind `staged`. It lists the stages and names the maximum percentage. The flag service holds the percentage now.

The stage record names the percentage that it proved. Each stage lasts at least 24 hours.

Refined 2026-12-19 ([A runtime proof from an agent sandbox proves each change and each activation stage, and a stage advances on it with no wait and no comparison](../../../decisions/0319-a-runtime-proof-from-an-agent-sandbox-proves-each-change-and-each-activation-stage-and-a-stage-advances-on-it-with-no-wait-and-no-comparison.md)): A stage advances when an agent records its runtime proof. The 24-hour minimum ends.

A flag of the kind `boolean` has one stage, "all users". It uses the same service calls and the same refusals.

The service names a user only by a keyed hash of the opaque identifier that the sign-in provider issues. A tenant end user never appears in a public place. [Feature flagging is a service with an API and database tables](0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md#the-subject) says how the service keeps the hash.

A percentage by user hash is not a traffic split. A user stays in the same bucket for the same flag, and a higher percentage keeps every earlier user. The canary kind stays refused. This ADR replaces two items in [An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md). They are the bullet "Boolean and per application only" and its canary wording.

## Consequences

- The flags manifest parser gains the `staged` kind.
- The service tables hold the stage, the audience and the percentage now.
- The "What it does not offer" bullet of the charter changes in the same pull request.
- Kore's own platform flags keep their overlay booleans. A user stage for them is a later brief.
