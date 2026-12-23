---
status: accepted
summary: The credential provider that decides one secret fetch for the egress gateway of Agent Substrate lives in a new small Kotlin app that Identity owns and that starts off by default.
date: 2026-12-22
last-verified: 2026-12-22
---

# ADR 0336: The credential provider lives in its own small Kotlin app that Identity owns

Source: [`infra/plans/26-access-and-grants.md`](../../../../infra/plans/26-access-and-grants.md)

## Context

The egress gateway of Agent Substrate needs one credential per fetch for a worker. The provider must decide each fetch from the worker identity that Grants holds. It reads the secret value from OpenBao only when that identity holds the grant. The request [each spawned worker gets its own short-lived identity with approved grants only](https://github.com/corekraft/kore/issues/8316) asks for this. [Decision (code-placement)](https://github.com/corekraft/kore/issues/8316#issuecomment-7970754214) sets the placement.

[Agent runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](../../agent-runtime/decisions/0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md) adopts Substrate. Substrate runs the agent sandboxes.

The worker credential contract, [worker credential](../../secrets/contracts/worker-credential.md), names the agent-runtime token proxy as the reader of a worker secret. The merged [Agent runtime adopts Agent Substrate for its agent sandboxes and stays the one API in front of it](../../agent-runtime/decisions/0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md) record states it. It says that there is no second injection path.

## Decision

1. The provider code lives in `apps/credential-provider`, a new small Kotlin app. Identity owns it, and it is off by default.
2. The provider asks Grants for the worker identity of one sandbox through a new read route. It reads OpenBao only through a port that the Secrets product supplies.
3. Grants gets no role that reads secret values.
4. Only the egress gateway of Agent Substrate reaches the provider.

For this secret read, the egress gateway of Agent Substrate replaces the token proxy design. That design is in [Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md). The provider reads the secret, and the token proxy does not.

This record refines the token proxy clauses of [A worker identity is a Grants record that ends with its sandbox](./0333-a-worker-identity-is-a-grants-record-that-ends-with-its-sandbox.md) for the secret read.

## Consequences

- The [Identity charter](../CHARTER.md) owns `apps/credential-provider/**`.
- The worker credential contract changes its named reader to the provider. That change is a later ticket. This record does not make it.
- This record gives no access, no consent for a credential, no deploy and no flag. Each of those needs its own decision.

## Reason

[Decision (code-placement)](https://github.com/corekraft/kore/issues/8316#issuecomment-7970754214) takes the recommendation. It places the provider in its own app that Identity owns. Putting the provider inside Grants would give Grants a role that reads secret values, which that decision forbids.
