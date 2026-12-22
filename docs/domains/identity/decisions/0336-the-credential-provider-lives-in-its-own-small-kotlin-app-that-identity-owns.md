---
status: accepted
summary: The credential provider that decides one secret fetch for the egress gateway of Agent Substrate lives in a new small Kotlin app, apps/credential-provider, that Identity owns and that starts off by default. Grants gets no role that reads secret values.
date: 2026-12-22
last-verified: 2026-12-22
---

# ADR 0336: The credential provider lives in its own small Kotlin app that Identity owns

Source: [request(identity): each spawned worker gets its own short-lived identity with approved grants only](https://github.com/corekraft/kore/issues/8316), decision comment [Decision (code-placement)](https://github.com/corekraft/kore/issues/8316#issuecomment-7970754214)

## Context

The egress gateway of Agent Substrate needs one credential per fetch for a worker. The provider must decide each fetch from the worker identity that Grants holds, and it must read the secret value from OpenBao only when that identity holds the grant. The request [each spawned worker gets its own short-lived identity with approved grants only](https://github.com/corekraft/kore/issues/8316) asks for this. The code of the provider had no place yet.

The worker credential contract, [worker credential](../../secrets/contracts/worker-credential.md), names the agent-runtime token proxy as the reader of a worker secret. The design brief of owner-main removes that second injection path, as the [decision comment](https://github.com/corekraft/kore/issues/8316#issuecomment-7970754214) states.

## Decision

1. The provider code lives in `apps/credential-provider`, a new small Kotlin app. Identity owns it, and it is off by default.
2. The provider asks Grants for the worker identity of one sandbox through a new read route. It reads OpenBao only through a port that the Secrets product supplies.
3. Grants gets no role that reads secret values.
4. Only the egress gateway reaches the provider.

This record refines the token proxy clauses of [A worker identity is a Grants record that ends with its sandbox](./0333-a-worker-identity-is-a-grants-record-that-ends-with-its-sandbox.md) for the secret read. The provider reads the secret, and the token proxy does not, because the design brief removes the second injection path.

## Consequences

- The Identity charter owns `apps/credential-provider/**`.
- The worker credential contract changes its named reader to the provider. That change is a later ticket. This record does not make it.
- This record gives no access, no consent for a credential, no deploy and no flag. Each of those needs its own decision.

## Reason

The decision comment takes the recommendation. It places the provider in its own app that Identity owns. Putting the provider inside Grants would give Grants a role that reads secret values, which the decision forbids.
