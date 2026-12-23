---
status: accepted
summary: A Job in kore-nonprod can make the CA and JWT signing keys of Agent Substrate and keep them as Kubernetes Secrets, each mounted only by the parts that need it, until the secrets store serves them or 2027-03-31.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0358: The Agent Substrate signing keys that a Job makes in kore-nonprod are a recorded exception to secrets living only in the store

Owner-main approved this exception in principle on 2026-12-23. Owner-main reads
the exact head of the change that adds this record before its merge. The request
is
[`feat(agent-runtime): a platform component installs a pinned Agent Substrate with a memory limit for each part, off`](https://github.com/corekraft/kore/issues/8479).

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines: [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). The principle allows a secret outside the store only when a recorded exception names it. This record is that exception.

## Context

The parts of
[Agent Substrate](0335-agent-runtime-adopts-agent-substrate-for-its-agent-sandboxes-and-stays-the-one-api-in-front-of-it.md)
prove their identity with certificates and tokens. Some parts sign them, so
they read a private key from a mounted file. The installer of Agent Substrate
makes these keys on the machine of the operator.

The `openbao` flag is off in kore-nonprod. The certificate signer also installs
before the secrets store. So the store cannot hold these keys now.

Owner-main chose the gVisor class only for kore-nonprod on 2026-12-23. So this
record names no key of the microVM class.

## Decision

Permit the keys in the table as Kubernetes Secrets.

### Scope

- kore-nonprod only, and the local proof cluster of the next marked sentence.
- **Local proof cluster.** A later change can remove this sentence: the
  exception also covers one throwaway local proof cluster, under
  [its limits](#the-local-proof-cluster).
- Only the keys in the table. No other key gains this exception.
- No other environment. Prod needs its own decision.

### The keys and their readers

| Secret                 | Namespace                          | Key         | Parts that read it                 |
| ---------------------- | ---------------------------------- | ----------- | ---------------------------------- |
| `service-dns-ca-pool`  | `podcertificate-controller-system` | CA          | `podcertificate-controller`        |
| `pod-identity-ca-pool` | `podcertificate-controller-system` | CA          | `podcertificate-controller`        |
| `postgres-ca-pool`     | `podcertificate-controller-system` | CA          | `podcertificate-controller`        |
| `actor-id-jwt-pool`    | `ate-system`                       | JWT signing | `ate-api-server`, `ate-idp-server` |
| `actor-id-ca-pool`     | `ate-system`                       | CA          | `ate-api-server`                   |
| `egress-mitm-ca-pool`  | `ate-system`                       | CA          | `atenet-egress`, `ate-controller`  |

A part gets a key only when the table names it. Each part mounts its Secret.
Only `ate-controller` reads one through the Kubernetes API, and only
`egress-mitm-ca-pool` by its name.

### Who makes the keys

- A Job named `substrate-pools` in the cluster makes each key.
- The Job never prints a key. No key goes into git, to a runner, to a
  workstation or into a log.
- The Job can only create a Secret. It cannot read, change or delete one. So a
  second run keeps each key that exists.

### Who can read a key

The parts in the table can read it. So can each of these:

- a cluster administrator, and root on a node of the cluster
- a platform controller that already holds a read of all Secrets
- each identity that can create a pod in the namespace of the Secret

`ate-idp-server` needs only the public keys. Agent Substrate mounts the full
pool there.

### Rotate

Rotate each key after a suspected leak. Rotate a CA before its certificate is
300 days old. The certificate lives one year.

1. Get the approval of owner-main for the work in kore-nonprod.
2. Stop each agent sandbox.
3. Delete the Secret of the key.
4. Run the Job again. It makes a new key and keeps each other key.
5. Restart each part that mounts the Secret.
6. Restart each pod that holds a certificate from the old CA.
7. Confirm that each part is ready and that one actor runs.

A rotation replaces the old key. Certificates and tokens of the old key fail,
so the work stops the agent sandboxes.

### When it ends

The exception ends at the first of these events:

- The secrets store serves in kore-nonprod and can hold these keys. Then the
  store gets new keys and External Secrets makes each Secret. The change that
  moves the keys deletes the old ones.
- Kore removes Agent Substrate. The change that removes it deletes each Secret.
- 2027-03-31. Only owner-main can renew the exception.

### The local proof cluster

Owner-main permits a throwaway local cluster for the recorded proof, with these
limits:

- The same Job makes new keys there. A key of kore-nonprod never enters it.
- No person or program copies a key out of the cluster, prints it or logs it.
- Nothing outside the cluster trusts these keys.
- The cluster holds no real account, token or sign-in.
- The API and each port of the cluster listen on the loopback address only.
- The cluster ends at most 24 hours after its start. The proof shows that no
  cluster, container or volume of the run stays.
- The keys die with the cluster.
- No cluster starts until a named party may delete it. A guard refuses
  `k3d cluster delete` to an agent. No agent works around the guard.
- The run takes the lease `~/lanes/local.lease` and obeys the load limits.

## Consequences

- The principle and [AGENTS.md](../../../../AGENTS.md) name this record as an
  exception.
- The record turns on no flag and changes no cluster.
- A person who can read a CA key can issue a certificate that the parts trust.
  The key of `egress-mitm-ca-pool` can read the traffic of an agent sandbox to
  the hosts that the egress gateway inspects.
- The later parts that mount a key of `ate-system` add it to the Job. They need
  no new record.
