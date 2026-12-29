---
status: accepted
summary: The Lanes service signs in with its projected ServiceAccount token through one federated client of the realm platform and a Kubernetes identity provider, with no stored secret; the client takes client credentials only, its access token lives 300 seconds with the audience agent-runtime, the projected token lives 600 seconds, a stolen projected token works until it expires, and the flag lanes-service-client is off in local and nonprod.
date: 2026-12-27
last-verified: 2026-12-27
---

# ADR 0434: The Lanes service signs in with its ServiceAccount token and no stored secret, through one client of the realm platform behind a flag that is off

Source: [feat(identity): the platform realm gives the Lanes service a client for agent-runtime, off](https://github.com/corekraft/kore/issues/9393)

Refines: [Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md)

Refines: [An agent client with the audience agent-runtime has standard token exchange off](0365-an-agent-client-with-the-audience-agent-runtime-has-standard-token-exchange-off.md)

## Context

The Lanes service asks agent-runtime to start an agent sandbox on kore-local. The call needs an access token of the realm platform. agent-runtime refuses a token without the audience `agent-runtime`. It also refuses a token without the claim `azp` or the claim `kore_suborg`.

A workload in the cluster has no stored secret. [Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md) says so.

Kubernetes projects a ServiceAccount token into the pod. Keycloak can read that token through a Kubernetes identity provider. The client authenticator is `federated-jwt`.

Keycloak checks the audience of such a token against the realm issuer, `https://<host>/realms/platform`. The projected token of the Lanes pod must name that issuer as its audience.

## Decision

- The realm platform declares one client for the Lanes service. Its client id is the SPIFFE id of the Lanes ServiceAccount of the environment. On local it is `spiffe://cluster.local/ns/lanes--local/sa/lanes`.
- The client takes the client authenticator `federated-jwt`. It holds no secret. The cluster, git and the secrets store hold no client secret for it.
- The client takes the client credentials grant only. It has no browser flow, no direct grant, no device grant and no token exchange. No person signs in through it.
- A Kubernetes identity provider of the realm trusts the issuer of the cluster's ServiceAccount tokens. The issuer is a chart value. On local, which runs on k3s, it is the k3s default, `https://kubernetes.default.svc.cluster.local`.
- The client accepts only an assertion whose subject is the subject of the Lanes ServiceAccount, `system:serviceaccount:<namespace>:<serviceaccount>`.
- The built-in flow `clients` of a new realm already has the step `federated-jwt` as an alternative step. Keycloak 26.8.2 showed this on 2026-12-29. The admin API refuses to add a step to a built-in flow with HTTP 400, so the chart adds no step.
- The access token of the client has the audience `agent-runtime`. It has the claim `kore_suborg` with the home suborg of the client. On local the suborg is `factory`. The access token lives 300 seconds.
- Lanes proves itself with a projected ServiceAccount token. Its audience is the realm issuer `https://<host>/realms/platform`. Its life is 600 seconds. Lanes sets these values in its own chart. This record does not set them.
- Keycloak accepts the projected token more than one time until it expires. The Kubernetes identity provider permits reuse, so Keycloak checks no replay.
- The flag `lanes-service-client` controls the whole client. It is off in local and in nonprod. With the flag off and `lanesServiceClient.disabled` false, the chart renders no client and no identity provider of the Lanes service. Turning the flag off does not end the client; setting `lanesServiceClient.disabled` to `true` does.
- This record turns no flag on, declares no secret and permits no read of a cluster.
- This client takes no scope and no claim `kore_product`. [The realm platform gives a caller of Lanes its scopes and names the product of a client](0435-the-realm-platform-gives-a-caller-of-lanes-its-scopes-and-names-the-product-of-a-client.md) decides them.

### Reasons

- A projected ServiceAccount token needs no secret to store, rotate or leak. The cluster therefore keeps no client secret for the Lanes service.
- The projected token is short, at 600 seconds. A long-lived token would widen the window after a theft.
- Keycloak 26.8.2 accepts the projected token more than one time until it expires. The client cannot refuse a repeated use. The short life is the only limit on a stolen token.

## Consequences

- A stolen projected token works until it expires. An access token from its last moment lives 5 more minutes. So access can last up to about 15 minutes after a theft. [The decision on the ticket](https://github.com/corekraft/kore/issues/9393#issuecomment-8116381779) accepts this window.
- A shorter life for the projected token shortens the window. Keycloak allows up to 3600 seconds for such a token. This record uses 600.
- Live objects survive a flag-off, because each one keeps the orphan rule and the Prune=false annotation. Ending the client on a cluster needs its own step and its own record.
- No live proof exists yet. A live read must check four points. It must check the issuer of a real projected token. It must check that the clients flow has the step. It must check that Keycloak can reach the issuer. It must check that Keycloak keeps the attributes of the client.
- An existing realm that does not have the step needs a separate change.
- A stored secret for the Lanes service needs its own decision. [Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md) forbids it for a workload in the cluster.
- A caller of Lanes outside the cluster, or a second service client for Lanes, needs its own decision.
