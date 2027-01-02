---
status: accepted
summary: An agent client may name accept-work and recommend, and the chart declares both behind the lanes-token-scopes flag, while open-lane stays with the owner.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0524: The Lanes scopes accept-work and recommend join the agent list

Source: [`infra/plans/29-wayfinder.md` § 1. What we build](../../../../infra/plans/29-wayfinder.md#1-what-we-build)

Refines: [The realm platform gives a caller of Lanes its scopes and names the product of a client](0435-the-realm-platform-gives-a-caller-of-lanes-its-scopes-and-names-the-product-of-a-client.md), and [Only the owner holds the scope open-lane](0517-only-the-owner-holds-the-scope-open-lane.md)

## Context

The platform realm declares the Lanes scopes, and an agent client may name them in its scopes. [The realm platform gives a caller of Lanes its scopes and names the product of a client](0435-the-realm-platform-gives-a-caller-of-lanes-its-scopes-and-names-the-product-of-a-client.md) set the list. [Only the owner holds the scope open-lane](0517-only-the-owner-holds-the-scope-open-lane.md) kept `open-lane` out of agent clients.

The Wayfinder work needs two more scopes. The product envoys and the owner accept work, and a reviewer recommends one action. Neither scope is on the list yet.

## Decision

The list of Lanes scopes gains two scopes: `accept-work` and `recommend`. The chart declares each one as a realm scope behind the `lanes-token-scopes` flag, and an agent client may name either scope in its scopes.

- `accept-work` is for the owner and the product envoys.
- `recommend` is for the reviewer alone.
- `open-lane` stays refused for an agent client, as before.

This record refines the two records named above. The list now holds eleven scopes, not nine.

The chart does not yet enforce who holds each scope. A client gets a scope only when its declaration names it. The owner's grant of `accept-work` is a later slice, in [Wayfinder Identity: let the owner sign in to Lanes](https://github.com/corekraft/kore/issues/10051), which gives the owner the Lanes scopes through a sign-in client.

## Consequences

- A named client in an overlay can hold `accept-work` or `recommend`, and the chart declares both scopes with the flag on.
- The chart refuses a client that names a scope outside the list, and the refusal names the list.
- The holder of each scope is set by the declaration of each client, in its overlay, not by the chart. A review must check that each declaration names the right scope for its holder.
- The flag stays off in every overlay, so no live client gets either scope.
