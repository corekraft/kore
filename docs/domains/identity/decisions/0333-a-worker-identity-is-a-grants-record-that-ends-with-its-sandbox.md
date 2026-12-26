---
status: accepted
summary: Each spawned worker gets one Grants record of its identity, with only the grant names that the provider approver approved for its suborg, and the record ends with the sandbox.
date: 2026-12-22
last-verified: 2026-12-26
---

# ADR 0333: A worker identity is a Grants record that ends with its sandbox

Source: [Access and Grants Plan, The Grants service](../../../../infra/plans/26-access-and-grants.md#step-3-the-grants-service)

## Context

Each worker that the sandbox runtime starts needs its own identity. It needs only the grants that it uses. The request [each spawned worker gets its own short-lived identity with approved grants only](https://github.com/corekraft/kore/issues/8316) asks for this.

The record [Agents have their own identity for each role and act for a person only by token exchange](./0310-agents-have-their-own-identity-for-each-role-and-act-for-a-person-only-by-token-exchange.md) gives one client to each role. A grant in that model belongs to a role, not to one worker. This record adds a worker identity beside that model. It does not replace it.

This record refines [Agents have their own identity for each role and act for a person only by token exchange](./0310-agents-have-their-own-identity-for-each-role-and-act-for-a-person-only-by-token-exchange.md) for workers. That record gives a grant to a role, not to one worker. This record also refines [Grant decisions live in the Grants service and the record holds only the request and the policy](./0308-grant-decisions-live-in-the-grants-service-and-the-record-holds-only-the-request-and-the-policy.md) for workers. That record keeps each grant decision in the Grants service. This record decides no new grant. The provider approver approves each worker grant name for the suborg.

This record makes three changes to the records above for workers, and each has a reason. The worker sends its grant names at each start, because each sandbox is short-lived and needs only the names that it uses. A Grants setting holds the approved names, because the provider approver approves each name once for the suborg, not in each request. A worker identity is not a login client, because the sandbox holds no token. The egress gateway of Agent Substrate asks the Kore credential provider for each credential, outside the sandbox. For workers, this record departs from [Workloads prove who they are with their platform identity and get short-lived tokens with no stored secret](./0309-workloads-prove-who-they-are-with-their-platform-identity-and-get-short-lived-tokens-with-no-stored-secret.md).

## Decision

1. A worker identity is a Grants record. It is not a login client.
2. The record holds the worker id, the sandbox id, the requester, the role, the grant names and the end time.
3. The grant names are the exact names that the worker asks for. The provider approver approves each name for the suborg under the approval policy of the Grants service. A Grants setting holds the approved names. The requester does not edit that setting. The Grants service refuses the whole request when it finds any name that the setting does not hold. A grant name in the secrets list is the name of the secret, such as model-key.
4. The identity and its grants end when the sandbox ends for any reason. They also end at the end time, which is at most 24 hours after the request.
5. Each use of a grant names one worker identity.
6. The sandbox holds no token. The egress gateway of Agent Substrate asks the Kore credential provider for each credential. This follows [The credential provider lives in its own small Kotlin app that Identity owns](./0336-the-credential-provider-lives-in-its-own-small-kotlin-app-that-identity-owns.md). The provider tells two workers apart by the sandbox ID. The sandbox ID is in the actor SPIFFE ID of each request, which has the form `spiffe://substrate-actor.local/actor/<atespace>/sandbox-<sandboxId>`. The provider reads the one worker identity that holds that sandbox ID.

## Consequences

- The Grants service adds three operations: issue, read and revoke a worker identity. No operation of today changes.
- A refusal of a grant name carries the code `GRANT_NOT_APPROVED` and names the grant. The Problem schema gets the optional field `code`.
- The Grants service refuses an end time more than 24 hours after the request with 400. A lost revoke ends the identity at its end time.
- No code reads the new operations yet. No flag turns them on.
- Not proven: that the egress gateway sets the actor SPIFFE ID from its own attestation of each sandbox. No code in `apps/credential-provider` checks it. The provider takes the sandbox ID from the request as the gateway sends it. The adoption record is [Agent runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](../../agent-runtime/decisions/0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md). It says that no test showed the reach between actors with an egress policy.
- Proven: a sandbox ID is unique across suborgs in the Grants service. While the first identity is active, the Grants service refuses a second issue from another suborg for the same sandbox ID. The refusal is `SANDBOX_CONFLICT`, and nothing changes. The test [refuses a sandbox id that another suborg holds and keeps the first identity](../../../../apps/grants/src/test/kotlin/dev/kore/grants/worker/WorkerIdentityDatabaseTest.kt) runs on the database. The same test runs on the store in memory in [WorkerIdentityTest](../../../../apps/grants/src/test/kotlin/dev/kore/grants/worker/WorkerIdentityTest.kt).
- Not proven for the provider: the provider still looks up the worker identity by sandbox ID alone. Then it refuses the identity when its suborg is not the suborg of the URI.
- Not built: the Grants contract and the production routes have no read of a worker identity by sandbox ID. The Grants service has `readBySandbox`, which no production route calls. Only the test-only Grants launcher serves `GET /api/v1/worker-identities?sandboxId=`. So the provider cannot get a worker identity by sandbox ID from production Grants yet.
