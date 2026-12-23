---
status: accepted
summary: A Job in kore-nonprod can make the two identity keys of the Agent Substrate object store and keep them in three Kubernetes Secrets, with the copies, rotation and end of the signing key exception.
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

## Decision

Permit the keys of two identities in three Kubernetes Secrets.

### Scope

- kore-nonprod only.
- Two identities: `substrate-writer` and `golden-digest-reader`. There is no
  shared administrator key.
- No other key gains this exception.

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

- A Job in the cluster makes the key pairs, as in
  [the signing key record](https://github.com/corekraft/kore/pull/8542).
- The Job never prints a key.
- The Job can only create a Secret. It cannot read, change or delete one.
- The three Secrets must agree. When some exist and others do not, the Job fails
  and names them. A person then deletes all three and runs the Job again.

### Who can read a key

The parts in the table can read it. So can each of these:

- a cluster administrator, and root on a node of the cluster
- a platform controller that already holds a read of all Secrets
- each identity that can create a pod in the namespace `ate-system`
- an identity that can run a command in a pod that reads the Secret
- an identity that can add a debug container to that pod

### Copies, rotation and end

[The signing key record](https://github.com/corekraft/kore/pull/8542) gives the rules
for copies, rotation and end. They apply to these three Secrets too.

- A rotation replaces all three Secrets together. The store pod, `atelet` and
  `ate-api-server` then restart.
- The exception ends on 2027-03-31 at the latest. Only owner-main can renew it.

## Consequences

- The principle and [AGENTS.md](../../../../AGENTS.md) name this record as an
  exception.
- The record turns on no flag and changes no cluster.
- A person who reads the writer key can change a golden snapshot. So a new
  agent sandbox can start from changed state.
- Owner-main accepts a loss of the volume of the object store. The record names
  no backup of it.
