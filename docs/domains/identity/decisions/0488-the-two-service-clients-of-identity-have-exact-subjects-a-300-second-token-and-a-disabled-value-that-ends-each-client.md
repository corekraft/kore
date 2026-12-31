---
status: accepted
summary: The agent runtime and credential provider service clients have exact SPIFFE client ids and ServiceAccount subjects, take the audience grants and client credentials only with no secret, and use a 300-second access token. A flag that is off renders no object of the client, but the client in Keycloak stays: the object has Prune false and no Delete in its management policies. A client ends only when its disabled value is true; the Client object then renders with enabled false, with the flag on or off. Disabled true is the way back. The agent runtime gets the local CA ConfigMap only with its flag and platform DNS on, and its token carries one suborg, acme.
date: 2026-12-31
last-verified: 2026-12-31
---

# ADR 0488: The two service clients of identity have exact subjects, a 300-second token and a disabled value that ends each client

Source: [proof(identity): the credential provider gives one actor its credential on the Substrate trial cluster and refuses the others](https://github.com/corekraft/kore/issues/8395)

Refines: [Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md)

Refines: [`The Lanes service signs in with its ServiceAccount token and no stored secret, through one client of the realm platform behind a flag that is off`](0434-the-lanes-service-signs-in-with-its-serviceaccount-token-and-no-stored-secret-through-one-client-of-the-realm-platform-behind-a-flag-that-is-off.md)

## Context

The platform realm holds service clients for workloads that prove who they are with a projected ServiceAccount token. [Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md) sets that form. [`The Lanes service signs in with its ServiceAccount token and no stored secret, through one client of the realm platform behind a flag that is off`](0434-the-lanes-service-signs-in-with-its-serviceaccount-token-and-no-stored-secret-through-one-client-of-the-realm-platform-behind-a-flag-that-is-off.md) sets the first service client of the realm platform.

The agent runtime and the credential provider need clients of the same form. Both call Grants with the audience `grants`. The chart also keeps a rule for agent clients in `agent-clients.yaml`: only test clients use the federated authenticator. The two service clients are not agents.

The agent runtime also needs the local CA ConfigMap in its namespace. The flag `agent-runtime-service-client` controls the client and that ConfigMap. The agent runtime token carries one suborg, `acme`.

## Decision

- The agent runtime client has the client id `spiffe://cluster.local/ns/agent-runtime--nonprod/sa/agent-runtime` and the subject `system:serviceaccount:agent-runtime--nonprod:agent-runtime`.
- The credential provider client has the client id `spiffe://cluster.local/ns/kore-credential-provider/sa/credential-provider` and the subject `system:serviceaccount:kore-credential-provider:credential-provider`.
- Both clients take the audience `grants` and the client credentials grant only. Neither client has a secret.
- The file `agent-clients.yaml` keeps the rule that only test clients use the federated authenticator. The two service clients are not agents. Their own template holds them. This record does not loosen the rule.
- The code writes the ConfigMap `kore-local-ca` in the agent runtime namespace. It writes the ConfigMap only when the flag `agent-runtime-service-client` is on. Platform DNS must also be on.
- The access token of each client lives 300 seconds.
- A flag that is off renders no object of the client. But the client in Keycloak stays. The object has `Prune=false` and no `Delete` in its management policies.
- Each client ends only when its disabled value is true. The `Client` object then renders with `enabled` false, with the flag on or off. Disabled true is the way back.
- The agent runtime has one suborg in its token, `acme`. It can issue worker identities for one suborg only. More suborgs need their own decision before kore-nonprod.

### Reasons

- One Kubernetes identity provider, `lanes-service-kubernetes`, serves all clients.
- The realm has one issuer and one alias.
- The issuer comes only from `lanesServiceClient.issuer`.

## Consequences

- `nonprod` has no values yet.
- A flag on there fails the render with its message, until `nonprod` has its own decision.
- The limit of one suborg applies to the agent runtime.
