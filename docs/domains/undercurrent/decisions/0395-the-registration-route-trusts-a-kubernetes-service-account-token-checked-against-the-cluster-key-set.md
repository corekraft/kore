---
status: accepted
summary: A registering subject proves its identity with a projected service account token that the key set of the cluster verifies, and no secret is stored.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0395: The registration route trusts a Kubernetes service account token, checked against the cluster key set

Source: [`infra/plans/24-undercurrent-cockpit.md` § Owners Register Their Subjects](../../../../infra/plans/24-undercurrent-cockpit.md#step-14-owners-register-their-subjects)

Refines: [Undercurrent is a platform service that keeps the records of every subject Kore runs](../../../decisions/0306-undercurrent-is-a-platform-service-that-keeps-the-records-of-every-subject-kore-runs.md). It adds how a subject proves its identity when it registers.

## Context

A subject registers with the Undercurrent registration route, and each report must come from the subject that it names. The producers run in the cluster, so the cluster already gives each of them an identity. The route must not hold a secret for this, because no application secret enters git, and a stored credential would need rotating.

## Decision

The route accepts a bearer token that is a projected Kubernetes service account token with exactly one audience, `undercurrent-registration`. The route checks the signature with the key set of the cluster, with RS256 only, the issuer, the expiry (required), the audience and the subject. The audience must be that one audience and no other, and the subject must equal an entry of the list of allowed subjects in full. The issuer, the key set address and the list are settings. With no allowed subject, every request is refused. The key set is kept for five minutes at most. A token whose key id is not held fetches the key set again, after a cooldown of ten seconds. A removed key is refused once the cache age passes.

## Consequences

No secret is stored for registration. A key rotation at the cluster needs no restart, and a removed key stops working within five minutes. A failed key set fetch refuses every request until the next fetch succeeds, so an outage of the key set refuses registrations and does not admit them. The cluster key set needs a network path and the cluster certificate authority for transport at turn-on, which a separate chart change provides.
