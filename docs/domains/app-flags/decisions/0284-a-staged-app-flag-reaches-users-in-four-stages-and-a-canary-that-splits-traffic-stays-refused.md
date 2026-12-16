---
status: proposed
summary: A staged flag has four stages that each last at least 24 hours. A percentage by user hash is not a traffic split, so the canary refusal stands.
date: 2026-12-16
last-verified: 2026-12-16
---

# ADR 0284: A staged app flag reaches users in four stages and a canary that splits traffic stays refused

Source: [Staged App Flags Plan § Step 3](../../../../infra/plans/25-staged-app-flags.md#step-3-named-group-and-percentage-stages)

Refines: [An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md)

## Context

[An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md) limits a flag to a boolean for a whole app. It refuses a percentage, a cohort and per-user targeting, and it refuses a canary that splits traffic. The owner set a new target on 2026-12-14. A feature turns on for one named user, a named group, a percentage of users and all users, each stage on proof.

## Decision

An app can declare a flag as staged. A staged flag has four stages in this order: one named user, one named group, a percentage of users and all users. The manifest declares the kind `staged`. It lists the stages and names the percentage. Each stage lasts at least 24 hours.

The state names a user only by the opaque identifier that the sign-in provider issues for a test or operator account. A tenant end user never appears in a public state file. One exception exists. The offline platform check on kore-nonprod names a placeholder identifier that no account holds.

A percentage by user hash is not a traffic split. A user stays in the same bucket for the same flag, and a higher percentage keeps every earlier user. The canary kind stays refused. This ADR replaces two items in [An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md). They are the bullet "Boolean and per application only" and its canary wording. The boolean `flags.json` stays as it is for flags that are not staged.

## Consequences

- The flags manifest parser and the state schema gain the `staged` kind.
- The "What it does not offer" bullet of the charter changes in the same pull request.
- Kore's own platform flags keep their overlay booleans. A user stage for them is a later brief.
