---
status: accepted
summary: Only the owner holds the Lanes scope open-lane; an agent uses it only through token exchange with a token that the owner gave it, and no client holds it now.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0517: Only the owner holds the scope open-lane

Source: [Build Wayfinder: the trusted, ordered work of each lane](../../../../infra/plans/29-wayfinder.md)

Refines: [The realm platform gives a caller of Lanes its scopes and names the product of a client](0435-the-realm-platform-gives-a-caller-of-lanes-its-scopes-and-names-the-product-of-a-client.md)

## Context

[The realm platform gives a caller of Lanes its scopes and names the product of a client](0435-the-realm-platform-gives-a-caller-of-lanes-its-scopes-and-names-the-product-of-a-client.md) lists the Lanes scopes that an agent client may name. Wayfinder adds the scope `open-lane`. With it, a caller may open a lane. Only the owner may open a lane.

## Decision

- Only the owner holds the scope `open-lane`.
- The chart refuses a render when an agent client names `open-lane` in its scopes. The refusal names the owner.
- An agent uses `open-lane` only with a token that the owner gave it, through token exchange. [Wayfinder Identity: let the owner sign in to Lanes](https://github.com/corekraft/kore/issues/10051) and [Wayfinder Identity: let an agent act for the owner](https://github.com/corekraft/kore/issues/10062) add that sign-in and that exchange.
- No client holds the scope now. The flag `lanes-token-scopes` declares the scope, and the flag is off.

## Consequences

- The list of Lanes scopes in [The realm platform gives a caller of Lanes its scopes and names the product of a client](0435-the-realm-platform-gives-a-caller-of-lanes-its-scopes-and-names-the-product-of-a-client.md) has nine scopes, not eight.
- No agent can use `open-lane` until [Wayfinder Identity: let the owner sign in to Lanes](https://github.com/corekraft/kore/issues/10051) and [Wayfinder Identity: let an agent act for the owner](https://github.com/corekraft/kore/issues/10062) add the sign-in and the token exchange.
