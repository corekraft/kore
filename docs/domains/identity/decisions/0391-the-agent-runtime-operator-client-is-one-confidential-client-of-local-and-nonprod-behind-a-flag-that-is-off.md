---
status: accepted
summary: One confidential client, agent-runtime-operator, is declared for local and nonprod behind a flag that is off in local. In kore-nonprod the flag is on, by the answer of owner-main on the ticket Turn the two agent runtime Keycloak clients on in kore-nonprod, and prod stays off; it takes the client credentials grant with a 300-second token, the audience agent-runtime and the suborg factory, its secret is a recorded exception in the Secret agent-runtime-operator-oidc, and its disabled switch ends it.
date: 2026-12-23
last-verified: 2026-12-28
---

# ADR 0391: The agent-runtime operator client is one confidential client of local and nonprod, behind a flag that is off in local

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
- The flag `agent-runtime-operator-client` applies to local and nonprod. The flag is off in local, unless kore-local turns it on under [the record that starts Agent Substrate on kore-local](../../agent-runtime/decisions/0446-kore-local-starts-agent-substrate-and-agent-runtime-by-itself.md). The flag is on in kore-nonprod, by [the answer of owner-main](https://github.com/corekraft/kore/issues/9170#issuecomment-8068801271) on [Turn the two agent runtime Keycloak clients on in kore-nonprod](https://github.com/corekraft/kore/issues/9170). The objects of the client show Ready on kore-nonprod. No sign-in there is proven yet. No other overlay declares the flag, and prod never gets the client.
- The switch `agentRuntimeOperatorClient.disabled` renders the client with `enabled: false`, with the flag on or off. The flag off alone does not end a client, because the chart keeps the objects. `disabled: true` ends it.
- Keycloak writes the client secret to the Secret `agent-runtime-operator-oidc` in namespace `keycloak`, through `writeConnectionSecretToRef`. The key is `clientSecret`.

## Exception: the client secret

The Secret `agent-runtime-operator-oidc` in namespace `keycloak` is a recorded exception to the rule that secrets live only in the secrets store. It holds the client secret of `agent-runtime-operator`.

- On kore-nonprod, only the Mac session reads the secret, through one shell pipe. The pipe writes no file and prints nothing.
- The cluster keeps the secret the same way as the other client secrets of the realm on nonprod.
- A local run with the flag on writes the same Secret on that local cluster. The exception covers this Secret too. The Mac session deletes that local cluster after the proof run, and in every case by 2027-01-31. On kore-local, the agent-runtime-lead role deletes the Secret `keycloak/agent-runtime-operator-oidc` with `--context k3d-kore-local`, after the flag `agent-runtime-operator-client` is off there. The deletion is due by 2027-01-31 at the latest.
- Owner-main added these words to the exception for a local proof cluster: "[On a local proof cluster, identity-lead reads the secret of that cluster one time, through one shell pipe to the local issuer. The pipe writes no file and prints only claims. The secret is new for that cluster and works nowhere else.](https://github.com/corekraft/kore/issues/9170#issuecomment-8068801271)"
- The secret does not rotate on its own. How a renewal rotates it is not decided yet. A renewal needs a new decision record that names the rotation.
- The exception ends at step 6 below, at the latest on 2027-01-31. The Secret is covered by the exception until then. A renewal needs a new decision record, accepted by 2027-01-31.
- `disabled: true` ends the client, not the Secret. The Secret is deleted by the Mac session, on the own line of owner-main, after the steps below.
- The removal follows the order that owner-main gave, which replaces the earlier ruling and [the advisor's decision on the secret lifecycle](https://github.com/corekraft/kore/issues/8776#issuecomment-8014163533) where they differ. Its ticket is [chore(identity): remove the agent-runtime-operator client and its Secret from nonprod by 2027-01-31](https://github.com/corekraft/kore/issues/8915).
  - Who: identity-lead owns the removal and files its ticket. Only the Mac session runs the steps on kore-nonprod, each after the approval of owner-main.
  - Step 1: apply `agentRuntimeOperatorClient.disabled` set to true on nonprod. Keycloak then shows the client with `enabled` false.
  - Step 2: confirm that Keycloak refuses a token request with the old secret.
  - Step 3: merge and apply one change that takes the declaration out of nonprod. That change removes both the flag `agent-runtime-operator-client` and the switch `agentRuntimeOperatorClient.disabled`, so no render shows the client as enabled. Step 3 must keep a spec test that asserts that no Client object stays in the render. Step 3 changes that test to assert that the default render of nonprod names no agent-runtime-operator object.
  - Step 4: the Mac session deletes the five objects of the chart that remain, on the own line of owner-main: ClientOptionalScopes `agent-runtime-operator-optional-scopes`, ClientDefaultScopes `agent-runtime-operator-default-scopes`, HardcodedClaimProtocolMapper `agent-runtime-operator-suborg`, AudienceProtocolMapper `agent-runtime-operator-audience`, then Client `agent-runtime-operator`. The Client keeps its orphan rule, so Keycloak keeps the disabled client. Confirm first that `spec.managementPolicies` of each live object is `["Observe", "Create", "Update", "LateInitialize"]`, with no `Delete` and no `*`. Do not use `--cascade=orphan`.
  - Step 5: the Mac session then deletes the Secret `keycloak/agent-runtime-operator-oidc`. Never print the Secret value.
  - Step 6: after 15 minutes, confirm that the Secret did not come back and that Keycloak still refuses a token request. The exception ends at this step.
  - The disabled client stays in Keycloak. The Mac session removes it on a separate line of owner-main, and identity-lead asks for that line.
  - Date: the removal ends within 7 days after the client goes off, and in every case by 2027-01-31. On 2027-01-24, if the client is still on and no renewal record is accepted, identity-lead raises it with owner-main and starts step 1.

## Consequences

- The objects of the client keep `spec.managementPolicies` set to `["Observe", "Create", "Update", "LateInitialize"]` and the `Prune=false` annotation, so a removal from git does not delete them.
- The field `deletionPolicy` is unknown to the namespaced kinds. The managed objects keep their orphan rule.
- Other agent clients keep their own secret reference, `clientSecretSecretRef`. This client writes its secret through `writeConnectionSecretToRef`.
- The plan [Access and Grants Plan](../../../../infra/plans/26-access-and-grants.md) retires client secrets for callers outside the cluster once SPIRE issues their identities. That step is deferred, and it does not change the end condition above.
