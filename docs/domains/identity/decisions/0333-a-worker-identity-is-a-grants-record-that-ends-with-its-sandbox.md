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

- The Grants service adds four operations: issue, read and revoke a worker identity, and read a worker identity by sandbox ID, which is `GET /api/v1/worker-identities?sandboxId=<sandboxId>`. No operation of today changes.
- A refusal of a grant name carries the code `GRANT_NOT_APPROVED` and names the grant. The Problem schema gets the optional field `code`.
- The Grants service refuses an end time more than 24 hours after the request with 400. A lost revoke ends the identity at its end time.
- No code reads the new operations yet. No flag turns them on.
- Not proven: that the egress gateway sets the actor SPIFFE ID from its own attestation of each sandbox. No code in `apps/credential-provider` checks it. The provider takes the sandbox ID from the request as the gateway sends it. The adoption record is [Agent runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](../../agent-runtime/decisions/0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md). It says that no test showed the reach between actors with an egress policy.
- Proven: a sandbox ID is unique across suborgs in the Grants service. While the first identity is active, the Grants service refuses a second issue from another suborg for the same sandbox ID. The refusal is `SANDBOX_CONFLICT`, and nothing changes. The test [refuses a sandbox id that another suborg holds and keeps the first identity](../../../../apps/grants/src/test/kotlin/dev/kore/grants/worker/WorkerIdentityDatabaseTest.kt) runs on the database. The same test runs on the store in memory in [WorkerIdentityTest](../../../../apps/grants/src/test/kotlin/dev/kore/grants/worker/WorkerIdentityTest.kt).
- Not proven for the provider: the provider still looks up the worker identity by sandbox ID alone. Then it refuses the identity when its suborg is not the suborg of the URI.
- Not built: the Grants contract and the production routes have no read of a worker identity by sandbox ID. The Grants service has `readBySandbox`, which no production route calls. Only the test-only Grants launcher serves `GET /api/v1/worker-identities?sandboxId=`. So the provider cannot get a worker identity by sandbox ID from production Grants yet.

## Refinement 2026-12-27

This refinement records how the Grants routes decide who calls them. The Decision stands. This refinement adds eight points to it. The routes are in [the worker identity routes authenticate the caller](https://github.com/corekraft/kore/issues/8504).

- The routes know the caller from its token. Each call sends a token of the realm platform for the audience `grants`. Grants reads the client from the claim `azp` and the suborg from the claim `kore_suborg`. The body does not name the caller. Grants refuses a body that names another requester or another suborg than the token. Reason: a caller sends its own body, so the body cannot prove who the caller is.
- Only listed clients issue and revoke. A client must be on the list `grants.worker-identity.issuing-clients` to issue or revoke. The list is empty by default, so no client can issue until a person adds it. Reason: a client that is not listed must not create or end a worker identity.
- A caller reads only in its own suborg. A read or a revoke of an identity of another suborg gets the same answer as an unknown id, and nothing changes. Reason: the answer does not show that the id exists.
- A withdrawn approval ends the identity for good. At each read and each repeat, Grants checks the names of the identity against the current approvals. If an approval no longer holds, Grants stores the identity as revoked. A new approval does not restore it. Reason: the provider approver can withdraw a grant at any time. A withdrawn grant must not come back through a new approval of the same identity.
- A token that fails its check gets 401. The caller must not send that token again, because it cannot become valid. A key set that Grants cannot read gets 503. The caller can send the call again, because the key set can come back. Reason: the caller can act on each answer only when the answer says what to do.
- A newer process stores the revoke of an identity. Each process takes a number from a database sequence when it starts. Each identity keeps the number of the process that issued it. A process with a higher number than the issuer stores the revoke when the identity has a name that the process does not approve. Reason: the newer process holds the newer approvals.
- An older process stores nothing. It answers 503 with the code APPROVALS_OUT_OF_DATE. The caller can send the call again. Reason: the older process cannot tell whether the name still holds, so it must not end the identity.
- The limit: a process that starts during a rollout with the old approvals counts as newer. It can revoke a new identity, and the worker then needs a new sandbox. Reason: a process cannot tell at start which approvals are current.

## Refinement of the sandbox lookup, 2026-12-27

This refinement adds the read that the credential provider uses to find a worker identity by its sandbox ID. The Decision stands. The read is `GET /api/v1/worker-identities?sandboxId=<sandboxId>`. The ticket is [Grants reads a worker identity by sandbox ID for the credential provider](https://github.com/corekraft/kore/issues/8732).

- A setting `grants.worker-identity.sandbox-reading-clients` lists the clients that may read by sandbox ID. The list is empty by default, so no client reads until a person adds it. Reason: a reader sees the identity of each suborg.
- The claim `azp` of a token of the realm platform for the audience `grants` names the reader. Grants checks the token's signature, issuer and expiry. The reader needs no claim `kore_suborg`. Reason: the credential provider acts for many suborgs, so one suborg cannot be its claim.
- A reader reads across suborgs. This narrows the rule of the 2026-12-27 refinement above that a caller reads only in its own suborg, for this read only. Reason: the credential provider must find the identity of the sandbox that calls it, in whichever suborg that sandbox runs.
- Grants refuses to start when one client is on the reading list and on `grants.worker-identity.issuing-clients`. Reason: a client that can read and also issue or revoke mixes two duties.
- The answer 200 has six fields: `workerIdentityId`, `sandboxId`, `suborg`, `state`, `expiresAt` and `secrets`. The field `secrets` lists the names that the identity holds, in each state. It never holds a value.
- A revoked or expired identity answers 200 with its state. A withdrawn approval stores the revoke, as the other reads do.
- The checks run in this order: the token, the reading list, the input, then the store.
- 401 for no valid token and for a token with no `azp`.
- 403 with the code `READER_NOT_LISTED` for a client that is not on the reading list. The fix names the list. The body is the same for a known and an unknown sandbox ID, and the store does not change.
- 400 with the code `INVALID_SANDBOX_ID` for a blank sandbox ID or one with a control character.
- 404 for an unknown sandbox ID. The body does not repeat the sandbox ID.
- The retryable 503 answers `KEY_SET_UNREACHABLE` and `APPROVALS_OUT_OF_DATE` also apply to this read.
- Each read writes `azp`, `sandboxId`, `workerIdentityId` and `suborg`. Each refusal writes `azp` and the code. A bad sandbox ID is never written as it arrived.

The limits of this read:

- A stolen reader token reads each identity with a known or guessed sandbox ID until the token expires. It gives names, never values.
- Grants cannot tell that a read is a real fetch by the credential provider.
- The key is the sandbox ID alone.
- No list route exists. A reader cannot list the identities of a suborg.
- This ticket makes no client and no audience mapper in the realm.
- This ticket does not build how the credential provider gets and renews its token.

## Built 2026-12-30

The read by sandbox ID is in the Grants contract and the production routes, after the bullet "Not built" in the Consequences above. The Decision stands. The rules are in the refinement of the sandbox lookup, 2026-12-27, above.
