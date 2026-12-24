---
status: accepted
summary: No SPIRE server runs now; a caller on kore-agent-runner gets one temporary client secret in kore-nonprod, and SPIRE is compared again before the second lane moves to a sandbox.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0366: No SPIRE server now, and one temporary client secret for a caller on kore-agent-runner

Source: [Access and Grants Plan, SPIRE for callers outside the cluster](../../../../infra/plans/26-access-and-grants.md#step-6-spire-for-callers-outside-the-cluster)

Refines: [Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](https://github.com/corekraft/kore/blob/main/docs/domains/identity/decisions/0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md)

## Context

The earlier decision is [Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](https://github.com/corekraft/kore/blob/main/docs/domains/identity/decisions/0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md). It says that SPIRE issues identities to callers outside the cluster, in a later step. It also says that until then a caller gets a client secret through the Secrets API. This record keeps that rule and adds limits for this caller, because the secret is a standing secret outside the cluster.

[Decision: Where does the SPIRE server run? What is the name and owner of its discovery endpoint? Who owns each outside caller that holds a Keycloak client secret?](https://github.com/corekraft/kore/issues/7903) of 2026-12-20 chose no SPIRE server now. At that time the only caller on record, hold-sync, stayed a host process on the private network, and it needed no SPIRE yet. The reopen trigger was the first caller that runs outside the private network, or a new standing client secret for a caller outside the cluster.

On 2026-12-23 that trigger was met. [Owner-main's comment that the reopen trigger is met](https://github.com/corekraft/kore/issues/7903#issuecomment-7982982460) says that agent-runtime needs one client secret for a caller on kore-agent-runner, for kore-nonprod. The need links to [the API knows its caller from a verified platform token](https://github.com/corekraft/kore/issues/8456). Owner-main accepted that secret as a temporary bridge, until the next review, where owner-main decides what happens to it.

## Decision

- No SPIRE server runs now. The placement and the name of the server stay open.
- Owner-main accepts one temporary client secret for that caller, under these limits:
  - It is for the platform realm of kore-nonprod only, never prod.
  - It is one client, for one role, with only the audience `agent-runtime`.
  - The secret goes through the Secrets API. It is in no file, unless owner-main accepts a recorded exception first.
  - It can be rotated and deleted, and its request shows how.
  - The client and its secret come to owner-main as their own request, with scope, place, undo and proof. The request waits for [the API knows its caller from a verified platform token](https://github.com/corekraft/kore/issues/8456) to merge.
- The next review comes before the second lane moves to a sandbox. Two lanes of one role would share one client, so the API could not tell them apart. At that review, owner-main compares a SPIRE server with a caller that runs inside the cluster and uses its ServiceAccount token. Owner-main then decides what happens to the secret.

Owner-main chose the temporary secret because only one caller needs an identity from outside the cluster now, and that need can end when the caller moves into the cluster and uses its ServiceAccount token. A SPIRE server is a lasting service that holds signing keys, so one caller that may go away does not justify it yet.

## Consequences

- The two items of the step SPIRE for callers outside the cluster in the [Access and Grants Plan](../../../../infra/plans/26-access-and-grants.md#step-6-spire-for-callers-outside-the-cluster) stay deferred, and each names this record.
- The temporary secret is a standing secret for a caller outside the cluster. The limits above bound it.
- Each new outside caller meets the reopen trigger again. It needs its own decision before it gets a client.
