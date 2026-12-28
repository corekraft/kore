---
status: accepted
summary: On kore-local only, the Agent Substrate keys may stay, the images of the GitHub workflows of this repository are accepted beside the local key, and starting the platform opens and closes the object store writes of Agent Substrate and the setup account as global owner of its API server by itself, within the limits of this record.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0446: kore-local starts Agent Substrate and agent-runtime by itself

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines, for kore-local only:

- [The Agent Substrate signing keys that a Job makes in kore-nonprod are a recorded exception to secrets living only in the store](0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md#kore-local)
- [The object store keys that a Job makes for Agent Substrate in kore-nonprod are a recorded exception to secrets living only in the store](0361-the-object-store-keys-that-a-job-makes-for-agent-substrate-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md#kore-local)
- [Kore installs Agent Substrate from unchanged copies of its upstream files](0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md#kore-local), for the start
- [The image trust authority](../../images/decisions/0028-image-trust-authority.md#kore-local), for the images
- [`App images are trusted by the platform workflow's identity and three attestations`](../../images/decisions/0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md#kore-local), for the images

The request is [`feat(agent-runtime): a platform component installs a pinned Agent Substrate with a memory limit for each part, off`](https://github.com/corekraft/kore/issues/8479).

## Context

The owner said yes on 2026-12-28 for the k3d cluster kore-local only. Owner-main confirmed the yes with the limits in this record. The owner-main yes of 2026-12-28 01:52Z covers both openings in [The start](#the-start), on kore-local only.

kore-local must run the images that the GitHub workflows built from main, with no local commit. So kore-local admits the exact workflow subjects of two records, beside its key.

A golden build needs two merged changes. Each one needs a person and a commit. kore-local has no person and no local commit for them. So the start replaces the two merged changes.

The two key records limit a local proof cluster to 24 hours. kore-local is not a proof cluster. So that limit does not apply to it:

- [The Agent Substrate signing keys that a Job makes in kore-nonprod are a recorded exception to secrets living only in the store](0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md)
- [The object store keys that a Job makes for Agent Substrate in kore-nonprod are a recorded exception to secrets living only in the store](0361-the-object-store-keys-that-a-job-makes-for-agent-substrate-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md)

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

- kore-local accepts the exact subjects of two records, beside the local key of the cluster:
  - [The image trust authority](../../images/decisions/0028-image-trust-authority.md#kore-local): the release workflow at an exact release tag.
  - [`App images are trusted by the platform workflow's identity and three attestations`](../../images/decisions/0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md#kore-local): the app images workflow at an exact 40-character commit SHA.
- Record [`The local app signer list is read by the lock and the delivery, and admission stays unchanged`](https://github.com/corekraft/kore/pull/9541) adds the local list of those commits for the lock and the delivery. This record decides that admission on kore-local accepts those commits too.
- The accepted workflow signatures are exact subjects. No pattern matches a subject.
- An unsigned image stays refused.
- Each other local cluster keeps only its key.

### The start

- Starting the platform on kore-local does the opening and the closing of Agent Substrate by itself. No person runs these steps.
- The start opens two things, and only when setup or a new sandbox image needs them. It never opens them at an ordinary start:
  - The chart value `store.substrateWrites` is `true`. The object store of Agent Substrate takes writes.
  - The setup account `system:serviceaccount:agent-runtime-substrate-setup:substrate-setup` is in `apiServer.bootstrapOwners`. While it is there, `ate-api-server` makes it a global owner.
- On kore-local, the start replaces the two merged changes of a golden build, as the context of this record says.
- Before it opens either one, the start checks three conditions. No actor has a sign-in. No actor has the state suspended. No local snapshot waits for an upload. The record below states the conditions:
  - [The object store keys that a Job makes for Agent Substrate in kore-nonprod are a recorded exception to secrets living only in the store](0361-the-object-store-keys-that-a-job-makes-for-agent-substrate-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md#the-identities)
- If one of the conditions is not true, the start stops, names it and opens nothing. The sandbox API is off while either one is open.
- The start closes both again, also after an error and after a stopped or killed run. The next start looks first and closes.
- Read the proof of the close from the running cluster. The only owner that `ate-api-server` names is `kore-no-bootstrap-owner`, and the store pod mounts the closed identities file `s3-closed.json`. Without that proof, the start ends red and the sandbox API stays off.
- The code that does the start has a test for an error in the middle of the start and a test for a killed run. This record requires both tests. The tests come with that code change, not with this record.

### The run

- The run checks that the API and each port of the cluster listen on the loopback address only.
- The role agent-runtime-lead replaces the keys of kore-local at least every 30 days. It follows the Rotate steps of these two kore-local sections, with `--context k3d-kore-local`:
  - [The Agent Substrate signing keys that a Job makes in kore-nonprod are a recorded exception to secrets living only in the store](0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md#kore-local)
  - [The object store keys that a Job makes for Agent Substrate in kore-nonprod are a recorded exception to secrets living only in the store](0361-the-object-store-keys-that-a-job-makes-for-agent-substrate-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md#kore-local)
- The cluster holds no real data, no real account, token or sign-in.
- No person or program copies a key out of the cluster, prints it or logs it.
- Nothing outside the cluster trusts these keys.

## Consequences

- The limits of the local proof cluster stay for each other local cluster. The record below states them:
  - [The Agent Substrate signing keys that a Job makes in kore-nonprod are a recorded exception to secrets living only in the store](0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md#the-local-proof-cluster)
- The record turns on no flag and changes no cluster.
- The end date of this record and of its kore-local parts is 2027-03-31. Owner-main can renew the end date.
- The end events of these two records apply to kore-local too:
  - [The Agent Substrate signing keys that a Job makes in kore-nonprod are a recorded exception to secrets living only in the store](0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md#when-it-ends)
  - [The object store keys that a Job makes for Agent Substrate in kore-nonprod are a recorded exception to secrets living only in the store](0361-the-object-store-keys-that-a-job-makes-for-agent-substrate-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md#when-it-ends)
- A key or a signer that this record does not name needs a new record.
