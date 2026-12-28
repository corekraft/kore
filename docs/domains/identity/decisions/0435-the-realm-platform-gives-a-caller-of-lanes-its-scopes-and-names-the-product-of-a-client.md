---
status: accepted
summary: The realm platform gives an agent client with the audience lanes its Lanes scopes as optional scopes, and it names the one product of a client in the claim kore_product; a client for several products gets no claim, and the flag lanes-token-scopes controls only the scopes and is off.
date: 2026-12-27
last-verified: 2026-12-27
---

# ADR 0435: The realm platform gives a caller of Lanes its scopes and names the product of a client

Source: [request(identity): the grants for Lanes callers and the sign-in for the lanes view (request from Lanes)](https://github.com/corekraft/kore/issues/7730)

Refines: [Standard token exchange goes ahead, and the session claim comes from a custom mapper in nonprod and prod](0320-standard-token-exchange-goes-ahead-and-the-session-claim-comes-from-a-custom-mapper-in-nonprod-and-prod.md) and [An agent client with the audience agent-runtime has standard token exchange off](0365-an-agent-client-with-the-audience-agent-runtime-has-standard-token-exchange-off.md)

## Context

Lanes needs a token that names what the caller can do. It also needs a token that names the product of the caller, because a caller reads and writes only the lane of its own product. No claim named a product. A suborg is not a product: the claim `kore_suborg` names a suborg, and a suborg can hold more than one product.

The advisor decision in [request(identity): the grants for Lanes callers and the sign-in for the lanes view (request from Lanes)](https://github.com/corekraft/kore/issues/7730#issuecomment-8114520876) sets the product claim that this record decides.

## Decision

- An agent client can take the audience `lanes`. It names its scopes from this list: `read`, `set-weight`, `write-request-state`, `admit`, `make-claim`, `order-queue`, `write-lane-record`, `read-lane-record`.
- The scopes are optional scopes. A caller names each scope in its token request.
- A client that speaks for one product names it. Git sets it. The access token then has the claim `kore_product` with that one value. No other place sets it.
- A client for several products gets no claim. Lanes then refuses a read or a write of a lane record. It never uses `kore_suborg` or the request body instead.
- The claim is not a grant. A token lives 5 minutes.
- The flag lanes-token-scopes controls the eight scopes and their attachment to a client. It is off. A declared client with the audience `lanes` gets that audience while the flag is off, and a client that names a product also gets the claim `kore_product`. No client is declared now.
- A client with the audience lanes has standard token exchange off, so it acts for no person. A client that must act for a person needs a new decision.
- This record declares no client and no secret.

### Reasons

- A scope for each product makes the scope list grow with each product.
- The claim `kore_suborg` means a different thing: it names a suborg, not a product.
- A product that the request body names has no check.
- No decision lets a caller of Lanes act for a person. An agent acts for a person only by token exchange, as [Agents have their own identity for each role and act for a person only by token exchange](0310-agents-have-their-own-identity-for-each-role-and-act-for-a-person-only-by-token-exchange.md) says. [An agent client with the audience agent-runtime has standard token exchange off](0365-an-agent-client-with-the-audience-agent-runtime-has-standard-token-exchange-off.md) sets the same switch for that audience.

## Consequences

- Each product needs its own client before its lane lead can write its record.
- Sessions that share one client cannot write a lane record, because that client names no product.
- A read across products is not decided by this record.
- A new caller outside the cluster needs its own decision.
