---
status: accepted
summary: On kore-local only, the Agent Substrate keys may stay, the images of the GitHub workflows of this repository are accepted beside the local key, and starting the platform opens and closes the object store writes of Agent Substrate by itself, within the limits of this record.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0446: kore-local starts Agent Substrate and agent-runtime by itself

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines: [Agent Substrate signing keys](0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md#kore-local) and [Agent Substrate object store keys](0361-the-object-store-keys-that-a-job-makes-for-agent-substrate-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md#kore-local), for kore-local only. The request is [`feat(agent-runtime): a platform component installs a pinned Agent Substrate with a memory limit for each part, off`](https://github.com/corekraft/kore/issues/8479).

## Context

The owner said yes on 2026-12-28 for the k3d cluster kore-local only. Owner-main confirmed the yes with the limits in this record.

The [Agent Substrate signing keys](0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md) and [Agent Substrate object store keys](0361-the-object-store-keys-that-a-job-makes-for-agent-substrate-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md) limit a local proof cluster to 24 hours. kore-local is not a proof cluster. So that limit does not apply to it.

The flag of [the agent-runtime operator client](../../identity/decisions/0391-the-agent-runtime-operator-client-is-one-confidential-client-of-local-and-nonprod-behind-a-flag-that-is-off.md) may be on in kore-local.

## Decision

### Scope

- kore-local only: the k3d cluster named kore-local.
- Each cluster that is not kore-local refuses these settings. kore-nonprod and kore-prod do not take them. The change that turns a setting on has a test that shows this.

### The keys

- The internal keys of Agent Substrate may stay on kore-local. These are the signing keys in the [kore-local section](0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md#kore-local) and the object store keys in the [kore-local section](0361-the-object-store-keys-that-a-job-makes-for-agent-substrate-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md#kore-local). Their limits are in those sections.
- No key of kore-nonprod enters kore-local.
- This record adds no key.

### The images

- kore-local accepts the images that the GitHub workflows of this repository sign, beside the local key of the cluster.
- The accepted workflow signatures are exact subjects. No pattern matches a subject.
- An unsigned image stays refused.

### The start

- Starting the platform on kore-local does the opening and the closing of Agent Substrate by itself. No person runs these steps.
- The opening is the window in which the object store of Agent Substrate takes writes, as [Agent Substrate object store keys](0361-the-object-store-keys-that-a-job-makes-for-agent-substrate-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md) describes.
- The opening closes again, also after an error.

### The run

- The run checks that the API and each port of the cluster listen on the loopback address only.
- A person replaces the keys of kore-local at least every 30 days.
- The cluster holds no real data, no real account, token or sign-in.
- No person or program copies a key out of the cluster, prints it or logs it.
- Nothing outside the cluster trusts these keys.

## Consequences

- The limits of the local proof cluster stay for each other local cluster, as [Agent Substrate signing keys](0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md) states them.
- The record turns on no flag and changes no cluster.
- This record sets no end date for kore-local. Owner-main decides any end date.
- A key or a signer that this record does not name needs a new record.
