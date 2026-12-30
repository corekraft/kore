---
status: accepted
scope: domain
summary: A give-back stores its reason and the name of the caller who ended the claim. Only the holder of the claim and the envoy of its product may give it back. The route accepts the scopes make-claim and order-queue, and the flag lanes-claims stays off.
date: 2026-12-30
last-verified: 2026-12-30
---

# A give-back keeps its reason, and only the holder of the claim or the envoy of its product may give the claim back

Source: [Lanes charter](../CHARTER.md#what-it-offers)

Ticket: [feat(lanes): a give-back keeps its reason, and only the opener of the claim may give it back](https://github.com/corekraft/kore/issues/9657)

## Context

The route [feat(lanes): give a claim back through the API](https://github.com/corekraft/kore/issues/7468),
merged as [feat(lanes): give a claim back through the API](https://github.com/corekraft/kore/pull/9653),
checks the reason of a give-back and then drops it. Wayfinder needs to know why a
ticket came back. The route also lets each caller with the scope `make-claim` end
any claim. The claim stores its holder, from the token, under
[Lanes starts the sandbox of a claim and binds the claim to its holder](0476-lanes-starts-the-sandbox-of-a-claim-and-binds-the-claim-to-its-holder.md).

## Decision

- Who may give a claim back: the holder of the claim, and the envoy of the product
  of the claim. Nobody else.
- The holder is the value that the claim stores from the token, in the column
  `holder` of V8604. No new column names the opener, and a name in the body
  changes nothing.
- The envoy is a token with the scope `order-queue` whose one product claim,
  `kore_product`, names the product of the claim. The realm platform gives that
  claim as [The realm platform gives a caller of Lanes its scopes and names the product of a client](../../identity/decisions/0435-the-realm-platform-gives-a-caller-of-lanes-its-scopes-and-names-the-product-of-a-client.md)
  states. No new scope and no new role are added, so Identity changes nothing.
  A token with `order-queue` for another product, with no product claim, or with
  more than one, gets 403.
- A claim with no stored product: only its holder may give it back. A claim with
  no stored holder: only the envoy may give it back.
- The route accepts the scope `make-claim` or the scope `order-queue`. Each other
  caller gets 403 with the code `forbidden`. The claim stays open, and neither the
  answer nor the log line names the holder.
- The end of the claim stores the reason and the name of the caller who ended it,
  in the end row, through V8609. The reason keeps the limit of 200 characters and
  goes through the check for secret forms. A reason that holds a secret form gets
  400, and it is neither stored nor logged.
- A repeat by a permitted caller after the end gets the same 200, as the
  [give-back route](https://github.com/corekraft/kore/issues/7468) decided. A caller
  that is not permitted gets 403 also after the end. The first reason and the first
  name stay in the store.
- The sandbox of the claim is not part of this change. It stays in
  [fix(lanes): give-back checks no holder and leaves the sandbox](https://github.com/corekraft/kore/issues/9757),
  after A1. The holder part of that ticket ends with this change.
- The change stays behind the flag `lanes-claims`, which is off. The routes answer
  404 while the flag is off.

## Reason

- A ticket that comes back needs its reason, so Wayfinder can read why.
- A second caller with the scope `make-claim` must not end a claim that another
  holder works on.
- The envoy of a product must be able to end a claim of that product, without a new
  role, so the product owner keeps control of its queue.
- The holder and the product come from the token and the store, never from the body,
  so a caller cannot name itself into the right to end a claim.

## Consequences

- The claim view does not show the reason or the name of the ender. The store
  keeps both, and the API hides them with the holder. The view waits for a
  decision of the owner.
- [fix(lanes): POST /claims answers 422 or 503 and not 409 for a held leaf](https://github.com/corekraft/kore/issues/9748)
  changes the same controller file. It is stacked on this change.
- Claims that ended before V8609 have no reason text and no name of the ender.
