---
status: accepted
summary: The flag service route reaches the external Gateway closed. It renders behind flag-service-gateway-route with no backend, so no call reaches the flag service until a rule that refuses a call with no token lands.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0372: The flag service route reaches the external Gateway closed until a no-token rule lands

Source: [Capability: the deploy gate of Kore reaches the flag service through the platform gateway, with Identity authentication](https://github.com/corekraft/kore/issues/7799)

## Context

The deploy gate runs in the Kore CLI, outside the cluster. The flag service runs inside it, so the gate needs a route from outside.

No Identity check exists yet at the gateway. Its contract test is skipped, and the flag `service-token-checks` is not in the catalog. The requests that would add it are [Capability request: both ingress Gateways check the issuer, the audience and the expiry of a token behind service-token-checks](https://github.com/corekraft/kore/issues/6925) and [Capability request: a route states the scopes that a token needs behind service-token-checks](https://github.com/corekraft/kore/issues/6926). Both use an `AgentgatewayPolicy`. In nonprod and prod the gateway class is `istio`, which does not read that policy.

## Decision

The route is an `HTTPRoute` named `flag-service` in `kore-system`. It attaches to the `https-platform` listener of `kore-gateway-external` and nowhere else. It matches the path `/api` and carries no `backendRefs`. Its hostname is `flags.<platform domain>`.

It renders only while `flag-service-gateway-route` is on. That flag is off in nonprod and prod, and it requires `flag-service`, `external-gateway`, `external-gateway-static-listener` and `platform-shared-gateway`.

The backend and the rule that refuses a call with no token land together, in the change that [Capability request: a gateway rule refuses a call with no token on the flag service route](https://github.com/corekraft/kore/issues/8801) answers.

## Reason

A route with no backend fails closed. No controller can send a call to the flag service through it, whatever policy a class does or does not read.

The external Gateway is the only Gateway the CLI outside the cluster can reach. `kore-gateway` is `ClusterIP` in nonprod and prod.

## Consequences

- The external Gateway has no rate limit in nonprod and prod. The platform release owner files that gap before a backend is added.
- The unguarded route in the flag service chart stays until [Capability request: remove the unguarded HTTPRoute of the flag service from the flagger chart](https://github.com/corekraft/kore/issues/8803) lands. That chart belongs to App flags.
- The credential of the gate is a separate decision and is not made here.
