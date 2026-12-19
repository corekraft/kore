---
status: accepted
summary: Standard token exchange goes ahead; the session claim uses a preview feature in nonprod only, with a custom protocol mapper for prod.
date: 2026-12-19
last-verified: 2026-12-19
---

# ADR 0319: Standard token exchange goes ahead, and the session claim stays in nonprod

Source: [`infra/plans/26-access-and-grants.md`](../../../../infra/plans/26-access-and-grants.md)

## Context

The [spike report on token exchange and the session claim](../spike-token-exchange-and-session-claim.md) answers two questions for Keycloak 26.8.2.

- Standard token exchange is a stable feature, named `token-exchange-standard:v2`, and Keycloak enables it by default. A requester client may use it only when its `standard.token.exchange.enabled` attribute is `true`. The default is `false`. The new token holds `sub` for the person and `azp` for the requester. It holds no `act`.
- No stable built-in path carries a session name from a client credentials request into a token claim. The parameterized scope mapper does, but it needs the preview feature `parameterized-scopes:v1`. Preview features are not recommended for production. A custom protocol mapper in a provider is the other route. It needs a Kore build.

## Decision

Owner-main decided under the owner's delegation, with four points.

1. Standard token exchange goes ahead. Each requester client gets `standard.token.exchange.enabled=true` through the chart, behind a flag that is off by default. The render goes to owner-main before nonprod.
2. The platform runs the preview feature `parameterized-scopes:v1` in nonprod only, behind a flag that is off in prod.
3. The prod route is a custom protocol mapper. It lives in a provider that Kore pins and builds in its image path. The provider has its own tests.
4. Prod activation needs that mapper proven in nonprod. The other option is the feature marked stable in a Keycloak release that Kore pins.

## Consequences

- No preview feature runs in prod.
- A prod token gets the session claim only through the custom mapper. Prod activation waits for the proof in nonprod, or for the stable feature in a pinned Keycloak release.
- Each live test in the spike report stays open. The team closes it when the test runs on a test realm and records the result.
