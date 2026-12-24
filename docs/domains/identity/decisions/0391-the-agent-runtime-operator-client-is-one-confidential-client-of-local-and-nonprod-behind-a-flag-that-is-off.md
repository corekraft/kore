---
status: accepted
summary: One confidential client, agent-runtime-operator, is declared for local and nonprod behind a flag that is off; it takes the client credentials grant with a 300-second token, the audience agent-runtime and the suborg factory, its secret is a recorded exception in the Secret agent-runtime-operator-oidc, and its disabled switch ends it.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0391: The agent-runtime operator client is one confidential client of local and nonprod, behind a flag that is off

Source: [feat(identity): nonprod declares one service client of agent-runtime for the sign-in proof](https://github.com/corekraft/kore/issues/8776)

Refines: [An agent client with the audience agent-runtime has standard token exchange off](0365-an-agent-client-with-the-audience-agent-runtime-has-standard-token-exchange-off.md)

Refines: [Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md), [No SPIRE server now, and one temporary client secret for a caller on kore-agent-runner](0366-no-spire-server-now-and-one-temporary-client-secret-for-a-caller-on-kore-agent-runner.md)

This caller differs from the caller of [No SPIRE server now, and one temporary client secret for a caller on kore-agent-runner](0366-no-spire-server-now-and-one-temporary-client-secret-for-a-caller-on-kore-agent-runner.md) in two ways. Its secret is written to a Kubernetes Secret through the chart, as the other realm clients on nonprod keep theirs, and not through the Secrets API. It has no SPIFFE-based ServiceAccount token, because it runs outside the cluster. The exception in this record ends as stated below.

## Context

The sign-in proof needs one caller that starts, reads and stops the agent sandboxes of agent-runtime. The service caller ruling of 2026-12-23, a note in the lanes notes that this repository does not hold, decided that this caller is one Keycloak client, with no lane, worker or person behind it.

The caller runs outside the cluster, so it cannot use a ServiceAccount token. It takes a client secret for now. The ruling sets an end date for that secret.

The client uses the claims of the agent clients of [An agent client with the audience agent-runtime has standard token exchange off](0365-an-agent-client-with-the-audience-agent-runtime-has-standard-token-exchange-off.md).

## Decision

- The chart of the platform Keycloak declares one confidential client, named `agent-runtime-operator`, in the realm `platform`. It takes the client credentials grant only, with no browser flow, no device grant, no direct grant and no token exchange.
- The client id is the SPIFFE id of the client in the agent namespace of the environment: `spiffe://cluster.local/ns/agents--local/sa/agent-runtime-operator` in local, and `spiffe://cluster.local/ns/agents--nonprod/sa/agent-runtime-operator` in nonprod.
- The client takes the audience `agent-runtime` in its access token, the suborg `factory` in the claim `kore_suborg`, and the default scope `basic` only. It takes no optional scope and no role.
- The access token lives 300 seconds.
- The flag `agent-runtime-operator-client` applies to local and nonprod, and it is off in both. No other overlay declares it, and prod never gets the client.
- The switch `agentRuntimeOperatorClient.disabled` renders the client with `enabled: false`, with the flag on or off. The flag off alone does not end a client, because the chart keeps the objects. `disabled: true` ends it.
- Keycloak writes the client secret to the Secret `agent-runtime-operator-oidc` in namespace `keycloak`, through `writeConnectionSecretToRef`. The key is `clientSecret`.

## Exception: the client secret

The Secret `agent-runtime-operator-oidc` in namespace `keycloak` is a recorded exception to the rule that secrets live only in the secrets store. It holds the client secret of `agent-runtime-operator`.

- Only the Mac session reads the secret, through one shell pipe. The pipe writes no file and prints nothing.
- The cluster keeps the secret the same way as the other client secrets of the realm on nonprod.
- The secret does not rotate on its own. How a renewal rotates it is not decided yet. A renewal needs a new decision record that names the rotation.
- The exception ends when the client goes off after the sign-in proof, or on 2027-01-31 if the client is not renewed by then. Nothing else ends it.
- The chart does not delete the Secret. Its objects orphan on delete, so `disabled: true` leaves the Secret in place. Removing the Secret is a step that nothing in this repository performs yet. Who removes it, and how, is an open decision for the identity lead, to be settled before 2027-01-31. Until it is settled, the Secret stays under this exception's end date.

## Consequences

- The objects of the client keep `deletionPolicy: Orphan` and the `Prune=false` annotation, so a removal from git does not delete them.
- Other agent clients keep their own secret reference, `clientSecretSecretRef`. This client writes its secret through `writeConnectionSecretToRef`.
- The plan [`infra/plans/26-access-and-grants.md`](../../../../infra/plans/26-access-and-grants.md) retires client secrets for callers outside the cluster once SPIRE issues their identities. That step is deferred, and it does not change the end condition above.
