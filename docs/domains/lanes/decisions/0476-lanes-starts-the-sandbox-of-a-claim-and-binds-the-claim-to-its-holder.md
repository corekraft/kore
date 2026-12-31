---
status: accepted
scope: domain
summary: Lanes starts one agent sandbox for a claim, binds the claim and its Idempotency-Key to the holder, and stores the leaf-already-claimed refusal so a late repeat gets the stored 409.
date: 2026-12-29
last-verified: 2026-12-29
---

# Lanes starts the sandbox of a claim and binds the claim to its holder

Source: [Lanes charter](../CHARTER.md#what-it-offers)

Ticket: [feat(lanes): Lanes asks agent-runtime for an agent sandbox for a claim](https://github.com/corekraft/kore/issues/9379)

## Context

The ticket [feat(lanes): Lanes asks agent-runtime for an agent sandbox for a claim](https://github.com/corekraft/kore/issues/9379)
asks Lanes to start one agent sandbox for a claim. The base make-claim took the
sandbox from the request body.

## Decision

- `POST /claims` keeps `leaf` and `role` only. Lanes asks agent-runtime for one
  sandbox after the eligibility check.
- The claim and its `Idempotency-Key` bind to the admitted caller, the holder,
  stored in V8604. The same holder with a new key gets the open claim with no
  second sandbox. Another holder gets 409 `leaf-already-claimed`. Another holder
  on the same key gets 409 `request-id-reused`.
- The agent-runtime repeat key is a derived hash, not the internal claim key
  that the ticket named. It is `lanes-claim-` plus 48 hex characters of sha256
  over the caller key, leaf, role, product, holder, suborg, lane and live.
- The single-flight lock is in process and needs one Lanes replica.
  [fix(lanes): two Lanes replicas can start two sandboxes for one leaf or key](https://github.com/corekraft/kore/issues/9751)
  follows.
- The next-claim turn lock is in process and needs one Lanes replica.
  `POST /next-claim` takes the sandbox lock first, then the turn lock. It holds
  the turn lock through the turn decision and the open of the claim. All
  next-claim calls wait for this lock. That wait includes their GitHub label
  reads.
  [fix(lanes): two calls at the same time can each get a claim from one turn](https://github.com/corekraft/kore/issues/9745)
  added this lock.
- A crash or store error between the ask and the claim row leaves one sandbox
  unattached. [fix(lanes): a crash between the sandbox ask and the claim row leaves one sandbox unattached](https://github.com/corekraft/kore/issues/9744)
  follows.
- The Lanes caller source port is fail-closed until
  [request(lanes): the Lanes service projects a ServiceAccount token for the realm platform](https://github.com/corekraft/kore/issues/9405)
  delivers the token.
- This record changes [An open that gets a held claim stores no request ID](0374-an-open-that-gets-a-held-claim-stores-no-request-id.md).
  Lanes now stores the leaf-already-claimed refusal for the key and holder, so
  the exception ends.

## Reason

- The claim binds to the holder, so a second holder cannot take the claim or its
  sandbox id.
- The derived ask key lets a repeat with the same caller key reuse the same
  agent-runtime request, and avoids a key conflict with the internal claim key.
- The stored refusal makes a late repeat safe after the holding claim ends.
- The turn lock makes the open-claim count and the claim insert one step. Two
  callers cannot both act on a stale turn snapshot.

## Consequences

- Until [fix(lanes): two Lanes replicas can start two sandboxes for one leaf or key](https://github.com/corekraft/kore/issues/9751)
  lands, two Lanes replicas can start two sandboxes for one leaf or key.
- Until [fix(lanes): a crash between the sandbox ask and the claim row leaves one sandbox unattached](https://github.com/corekraft/kore/issues/9744)
  lands, a crash or store error between the ask and the claim row leaves one
  sandbox unattached.
- A live start waits for
  [request(lanes): the Lanes service projects a ServiceAccount token for the realm platform](https://github.com/corekraft/kore/issues/9405),
  because the caller source port answers fail-closed until then.
- A repeat of a stored leaf-already-claimed refusal gets the same 409 body after
  the holding claim ends, opens no new claim, and asks for no sandbox.
- The ticket
  [fix(lanes): two Lanes replicas can start two sandboxes for one leaf or key](https://github.com/corekraft/kore/issues/9751)
  follows this limit. Until it lands, two Lanes replicas can each open a claim
  from one turn.

## Follow-up

The product of a claim is the product of the request that opened it. A repeat
request for an open claim stores its own `claim_requests` row, and that row can
carry no product or another product. The product lookup reads the row of the
opening request, so the envoy of the opening product gets the claim back and an
envoy of another product gets 403.
