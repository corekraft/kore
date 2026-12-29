---
status: accepted
summary: A Job in kore-nonprod can make the keys of the two identities of the Agent Substrate object store and keep them in one Kubernetes Secret, until 2027-03-31 at the latest.
date: 2026-12-23
last-verified: 2026-12-28
---

# ADR 0361: The object store keys that a Job makes for Agent Substrate in kore-nonprod are a recorded exception to secrets living only in the store

Owner-main ruled on 2026-12-23 that kore-nonprod gets a small object store for
Agent Substrate, with two identities. Owner-main reads the exact head of the
change that adds this record before its merge. The request is
[`feat(agent-runtime): a platform component installs a pinned Agent Substrate with a memory limit for each part, off`](https://github.com/corekraft/kore/issues/8479).

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines: [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). The principle allows a secret outside the store only when a recorded exception names it. This record is that exception.

## Context

[Agent Substrate](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md)
needs an object store for its golden snapshots. kore-nonprod has none, so a
small SeaweedFS store runs in the cluster. It is a part of the Substrate
component, behind its flag, which is off. It leaves with Agent Substrate.

The store knows each identity by a key pair. The `openbao` flag is off in
kore-nonprod, so the secrets store cannot hold the keys now. They are platform
secrets, not application secrets, and they never go into git.

"The object store" in this record is the SeaweedFS store. "The secrets store"
is the store of the principle.

Owner-main ruled that the rules for copies, rotation and end of these keys
follow the rules of the signing keys. That record is
[The Agent Substrate signing keys that a Job makes in kore-nonprod are a recorded exception to secrets living only in the store](0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md).

## Decision

Permit the keys of two identities in one Kubernetes Secret.

### Scope

- kore-nonprod only, and the local proof cluster of the next marked sentence.
- **Local proof cluster.** A later change can remove this: the exception also
  covers the store key pairs of one throwaway proof cluster, under
  [its limits](#the-local-proof-cluster).
- Two identities: `substrate-writer` and `golden-digest-reader`. There is no
  shared administrator key.
- No other key gains this exception.
- The object store holds golden snapshots of Agent Substrate only.
- A network policy admits only the parts that read or write the store, and the
  digest Job. The store has no ingress, no node port and no console.

### The identities

| Identity and state                  | Rights                                                                      |
| ----------------------------------- | --------------------------------------------------------------------------- |
| `substrate-writer`, writes closed   | `Read` and `List` on `ate-golden`, and no write                             |
| `substrate-writer`, writes open     | `Read`, `List`, `Write` and `Tagging` on `ate-golden`                       |
| `golden-digest-reader`, both states | `Read` and `List` on `ate-golden/atespaces/<atespace>/tags/*`, and no write |

The store starts with writes closed. Open them only for a golden build. Open
them only when no actor has a sign-in, no actor has the state suspended and no
local snapshot waits for an upload. Close them when the build ends.

Writes stay closed so that the memory of an agent sandbox does not go to the
store. This does not refuse a suspend. The memory then stays on
the disk of the node. The three conditions prevent an upload of the memory of a
signed-in agent sandbox when writes open. While the store takes no writes, the Substrate
key cannot change a golden snapshot.

### The Secret and its readers

One Secret, `ate-golden-store`, in the namespace `ate-system`.

| Entries                                            | Holds                                           | Parts that get them                                   |
| -------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------- |
| `s3-closed.json`                                   | the keys of both identities, with writes closed | the store pod only                                    |
| `s3-open.json`                                     | the keys of both identities, with writes open   | the store pod only                                    |
| `writer-access-key-id`, `writer-secret-access-key` | the key pair of `substrate-writer`              | `objectstore-plugin` in `atelet` and `ate-api-server` |
| `reader-access-key-id`, `reader-secret-access-key` | the key pair of `golden-digest-reader`          | the digest Job only                                   |

Each part gets only its own entries.

- The store pod mounts one of `s3-closed.json` and `s3-open.json` with `items`,
  as the file `s3.json`.
- The chart value `store.substrateWrites` selects the entry. Its default is
  `false`, which selects `s3-closed.json`.
- Both entries hold the same key pairs.
- The other parts take `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` with
  `secretKeyRef`.

A golden build is a merged change of the value to `true`, the build, and a merged
change back to `false`.

The change that installs the store has a test of the render. It shows that no
part gets an entry of another part, and it shows the default. A rehearsal shows
that the store refuses a write with `s3-closed.json`.

### Who makes the keys

- A Job in the cluster makes the key pairs, from the random source of its
  runtime. An access key has 20 hexadecimal characters. A secret key has 40.
- The Job never prints a key. No key goes into git or into a log, and no key
  goes to a runner or a workstation.
- One create writes each entry of the Secret.
- The Job can only create a Secret. It cannot read, change or delete one.
- Kubernetes creates one Secret completely or not at all. So a partial set of
  keys cannot exist.
- A second run gets `already exists` and ends with success. It keeps the keys.

### Who can read a key

The parts in the table can read their entries. A pod definition holds these
readers apart, not an access right of Kubernetes. A reader of the Secret reads
each entry.

At Agent Substrate v1.1.0, only the Role `ate-controller` of its parts reads a
Secret in `ate-system` through the API. Its right names `egress-mitm-ca-pool`
only, so it cannot read `ate-golden-store`. The signer has no such right. A
credential provider of Agent Substrate has one, and Kore does not install it.

So can each of these:

- a cluster administrator, and root on a node of the cluster
- a platform controller that already holds a read of all Secrets
- an identity that can get, list or watch Secrets in the namespace `ate-system`
- each identity that can create a pod in the namespace `ate-system`
- an identity that can run a command in a pod that reads the Secret
- an identity that can add a debug container to that pod

### One exception for a workstation, on 2026-12-26

The owner permitted one exception to the rule that no key goes to a runner or
a workstation. It applied to the checks of the rehearsals and of the first
sign-in in kore-nonprod. The checks used it, and it ended on 2026-12-26 with
that sign-in.

- It covered the key pair of `substrate-writer` only.
- Two checks used it. With writes closed, one check tried a write that the
  store must refuse. The other check compared the objects in `ate-golden` with
  the record of the golden snapshot.
- For each request to the store, a check read the key pair from the Secret
  `ate-golden-store` and passed it through a pipe. No check showed the key or
  saved it.
- The exception permits no later use. A later use needs a new decision of
  the owner.

### Copies of a key

These Secrets stay in the same k3s datastore as the signing keys. On
2026-12-23, git configures no copy of them that leaves kore-nonprod.

- k3s encrypts them in the datastore, on the disk of the VM. The key is on the
  same disk.
- The backup jobs and the copy before an upgrade are off in kore-nonprod.
- root on kore-epyc can read the disk of the VM.
- Git does not show whether the host matches these files now, or whether a
  person or a service copies a disk. That is not known.

### Rotate

Rotate the keys after a suspected leak. A key pair has no lifetime, so no date
forces a planned rotation. The keys are in one Secret, so they change together.
Each `kubectl` step uses `--context kore-nonprod`.

1. Get the approval of owner-main for the work in kore-nonprod.
2. Confirm that no agent sandbox runs. After a suspected leak, stop each one.
3. Delete the Secret `ate-golden-store`.
4. Run the Job again. It makes new keys.
5. Restart the store pod, `atelet` and `ate-api-server`. The digest Job reads
   the new key at its next run.
6. Confirm that each part is ready and that one actor runs.

A rotation is not free of downtime. The exception to It just works, which covers
these keys, is in the record below:

[The Agent Substrate signing keys that a Job makes in kore-nonprod are a recorded exception to secrets living only in the store](0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md#the-exception-to-it-just-works)

A rotation does not change a copy. An old copy of the datastore still holds the
old keys.

### When it ends

The exception ends at the first of these events:

- The secrets store serves in kore-nonprod and can hold these keys. Then the
  store gets new keys and External Secrets makes each Secret. The change that
  moves the keys deletes the old ones.
- Kore removes Agent Substrate. The change that removes it deletes the Secret
  and the object store.
- 2027-03-31. Only owner-main can renew the exception. Without a renewal, the
  agent runtime lane removes Agent Substrate from kore-nonprod and deletes the
  Secret before that date, with the approval of owner-main.

### The local proof cluster

Owner-main permits the store key pairs in the throwaway local cluster of a
recorded proof. Each limit of
[the local proof cluster of the signing keys](0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md#the-local-proof-cluster)
applies. Where a run script makes the key pairs, it stands in the place of the
Job. These limits apply also:

- Each run makes new key pairs, from a random source.
- The key pairs open only the store inside that cluster.
- No person or program prints a key.
- No file in git, and no file outside the state of the cluster, holds a key.
- The key pairs end with the cluster.

In the run of 2026-12-23, a run script makes the key pairs in three Secrets:
`ate-system/s3-server`, `ate-system/s3-writer` and `proof-digest/s3-reader`.

Until 2027-01-06, the exception also covers one throwaway local cluster at a time
for the rehearsal of the rotation steps, with the same limits.

### kore-local

The object store key pairs may stay on kore-local, the k3d cluster named kore-local. The limits of the kore-local section apply, as the record below states:

[The Agent Substrate signing keys that a Job makes in kore-nonprod are a recorded exception to secrets living only in the store](0358-the-agent-substrate-signing-keys-that-a-job-makes-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md#kore-local)

For the scope, read [kore-local starts Agent Substrate and agent-runtime by itself](0446-kore-local-starts-agent-substrate-and-agent-runtime-by-itself.md). The 24-hour limit of the local proof cluster does not apply to these key pairs.

- The end events of [When it ends](#when-it-ends) apply to kore-local too, and so does 2027-03-31.
- The role agent-runtime-lead deletes the Secret `ate-golden-store` in `ate-system` and the object store with its data, on kore-local, with `--context k3d-kore-local`. The deletion is due at the first end event of [When it ends](#when-it-ends), and by 2027-03-31 at the latest.
- The start of [kore-local starts Agent Substrate and agent-runtime by itself](0446-kore-local-starts-agent-substrate-and-agent-runtime-by-itself.md) replaces the two merged changes of a golden build. No person and no local commit make them on kore-local. The three conditions of [The identities](#the-identities) still apply before the start opens the writes. The start closes the writes when the build ends, also after an error and after a stopped or killed run.
- The role agent-runtime-lead replaces these key pairs at least every 30 days, with the Rotate steps of this record and `--context k3d-kore-local`. Steps 2 to 6 apply. Step 1 does not apply, because it asks for the approval of owner-main for kore-nonprod work.

## Consequences

- The principle and [AGENTS.md](../../../../AGENTS.md) name this record as an
  exception.
- The record turns on no flag and changes no cluster.
- A person who reads the writer key can change a golden snapshot while writes
  are open. So a new agent sandbox can start from changed state.
- Owner-main accepts a loss of the volume of the object store. The golden
  snapshot is then made again under a new template name, with a new digest. The
  record names no backup of it.
