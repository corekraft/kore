---
status: proposed
summary: A sharper line replaces the sentence "no runtime flag service": no network service answers a flag to an app, and in-app evaluation of a mounted file is not such a service.
date: 2026-12-16
last-verified: 2026-12-16
---

# ADR 0283: In-app evaluation of a mounted flag file is not a runtime flag service

Source: [Staged App Flags Plan § Step 0](../../../../infra/plans/25-staged-app-flags.md#step-0-decide-and-prove-the-stack)

Refines: [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md)

## Context

[Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md) says there is no runtime flag service. The owner wants a feature to reach one named user, then a group, then a percentage of users, then all users. The app must tell which user it serves, so the app must evaluate a rule. The question is whether that rule evaluation is a runtime flag service.

## Decision

A sharper line replaces the line "There is no runtime flag service". The new line has three parts:

- No network service answers a flag to an app.
- An app evaluates a mounted file in its own process.
- The state stays in git.

A flag service is a network service that an app calls to learn a flag. An app that evaluates a mounted file in its own process is not such a service. Its state is still a file in git, rendered into the pod. A network flag service stays refused.

The 2026-11-23 refinement of [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md) keeps its words as history. A new dated refinement of that ADR replaces the sentence "There is no runtime flag service" with the sharper line. It adds two notes. One note says that a live run and an owner waiver stay valid for a flag that is not staged. The other note points to the stage 1 limit. The charter invariant gains the words "There is still no service, only a file" and the same sentence.

The lane files the capability requests that the charter asks for. Two decisions answer those requests:

- [Decide how a feature activates for one user, a group, a percentage and all users, each stage on proof](https://github.com/corekraft/kore/issues/5698)
- [Decide how Kore compares the users who have a change with the control group at each rollout stage](https://github.com/corekraft/kore/issues/5910)

## Consequences

- A git revert still rolls a flag back.
- The BFF template adds the flagd-core library behind a Kore provider. The build tests that the library makes no network call on the request path.
- A later control plane app may write the state, but it does not answer a request path of a user.
