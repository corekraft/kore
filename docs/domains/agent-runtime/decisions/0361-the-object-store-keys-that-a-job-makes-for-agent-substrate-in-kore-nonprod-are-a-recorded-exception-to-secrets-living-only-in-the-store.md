---
status: accepted
summary: A Job in kore-nonprod can make the keys of the two identities of the Agent Substrate object store and keep them in three Kubernetes Secrets, until 2027-03-31 at the latest.
date: 2026-12-23
last-verified: 2026-12-23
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
follow the rules of the signing keys. That record arrives with the pull request
[docs(agent-runtime): record the exception for the Substrate signing keys that a Job makes in kore-nonprod](https://github.com/corekraft/kore/pull/8542).

## Decision

Permit the keys of two identities in three Kubernetes Secrets.

### Scope

- kore-nonprod only.
- Two identities: `substrate-writer` and `golden-digest-reader`. There is no
  shared administrator key.
- No other key gains this exception.
- The object store holds golden snapshots of Agent Substrate only.
- A network policy admits only the parts that read or write the store, and the
  digest Job. The store has no ingress, no node port and no console.

### The identities

| Identity               | Rights                                                                      |
| ---------------------- | --------------------------------------------------------------------------- |
| `substrate-writer`     | `Read`, `Write`, `List` and `Tagging` on `ate-golden`                       |
| `golden-digest-reader` | `Read` and `List` on `ate-golden/atespaces/<atespace>/tags/*`, and no write |

### The Secrets and their readers

Each Secret is in the namespace `ate-system`.

| Secret                    | Holds                                       | Parts that read it                                    |
| ------------------------- | ------------------------------------------- | ----------------------------------------------------- |
| `ate-golden-store-config` | `s3.json`, with the keys of both identities | the store pod only                                    |
| `ate-golden-store-writer` | the key pair of `substrate-writer`          | `objectstore-plugin` in `atelet` and `ate-api-server` |
| `ate-golden-store-reader` | the key pair of `golden-digest-reader`      | the digest Job only                                   |

The store pod reads the keys of both identities. The other parts read their key
pair from the environment variables `AWS_ACCESS_KEY_ID` and
`AWS_SECRET_ACCESS_KEY`.

### Who makes the keys

- A Job in the cluster makes the key pairs, from the random source of its
  runtime. An access key has 20 hexadecimal characters. A secret key has 40.
- The Job never prints a key. No key goes into git or into a log, and no key
  goes to a runner or a workstation.
- The Job can only create a Secret. It cannot read, change or delete one. So a
  second run keeps each Secret that exists.

### A partial set stops the Job

The three Secrets must agree. Before the Job creates a Secret, it asks the
cluster for all three with a server-side dry run. When some exist and others do
not, the Job creates none and fails. Its error names the Secrets that exist and
the next step.

The next step is the [Rotate](#rotate) steps: an agent or a person does them,
with the approval of owner-main. So the parts restart and hold no old key.

This is an exception to
[Every operation is safe to retry](../../../principles/safety/every-operation-is-safe-to-retry.md).
The reason: a Job that can only create a Secret cannot read the keys that exist,
so it cannot complete the set. The approval of this record by owner-main also
approves this exception.

### Who can read a key

The parts in the table can read it. So can each of these:

- a cluster administrator, and root on a node of the cluster
- a platform controller that already holds a read of all Secrets
- each identity that can create a pod in the namespace `ate-system`
- an identity that can run a command in a pod that reads the Secret
- an identity that can add a debug container to that pod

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
forces a planned rotation. Do the three Secrets together.

1. Get the approval of owner-main for the work in kore-nonprod.
2. Confirm that no agent sandbox runs. After a suspected leak, stop each one.
3. Delete the three Secrets.
4. Run the Job again. It makes new keys.
5. Restart the store pod, `atelet` and `ate-api-server`. The digest Job reads
   the new key at its next run.
6. Confirm that each part is ready and that one actor runs.

A rotation does not change a copy. An old copy of the datastore still holds the
old keys.

### When it ends

The exception ends at the first of these events:

- The secrets store serves in kore-nonprod and can hold these keys. Then the
  store gets new keys and External Secrets makes each Secret. The change that
  moves the keys deletes the old ones.
- Kore removes Agent Substrate. The change that removes it deletes the three
  Secrets and the object store.
- 2027-03-31. Only owner-main can renew the exception. Without a renewal, the
  agent runtime lane removes Agent Substrate from kore-nonprod and deletes the
  three Secrets before that date, with the approval of owner-main.

## Consequences

- The principle and [AGENTS.md](../../../../AGENTS.md) name this record as an
  exception.
- The record turns on no flag and changes no cluster.
- A person who reads the writer key can change a golden snapshot. So a new
  agent sandbox can start from changed state.
- Owner-main accepts a loss of the volume of the object store. The golden
  snapshot is then made again under a new template name, with a new digest. The
  record names no backup of it.
