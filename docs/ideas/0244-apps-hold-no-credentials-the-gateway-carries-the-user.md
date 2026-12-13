---
summary: Each call from an app goes through a gateway with the identity of its user. The backend applies the permissions of that user
hypothesis: The gateway puts the Keycloak identity of the user on each call from an app. Then the app needs no stored credential for a platform backend.
expected-outcome: A golden-path app uses its backend with no credential Secret. The backend refuses a call for a user who has no access.
measurement: Count the credential Secrets in the namespace of a test app, and run one allowed call and one refused call through the gateway.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5437
---

# Idea 0244: Apps hold no credentials: the gateway carries the identity of the user

## Context

It is near the identity capability: one platform OPA authorizer decides protected requests on their context. Research must find if Keycloak token exchange and agentgateway can carry the user identity to a backend. Lane: tenancy-lead.

Addition: the platform keeps credentials encrypted. It puts a credential on a request only when the request goes to its intended host. Thus no app or agent holds a key.
