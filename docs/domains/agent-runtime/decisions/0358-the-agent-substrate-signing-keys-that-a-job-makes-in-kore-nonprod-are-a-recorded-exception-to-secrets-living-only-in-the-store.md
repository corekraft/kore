---
status: accepted
summary: A Job in kore-nonprod can make the CA and JWT signing keys of Agent Substrate and keep them as Kubernetes Secrets, each mounted only by the parts that the record names, until the secrets store serves them or 2027-03-31.
date: 2026-12-23
last-verified: 2026-12-28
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

## Decision

Permit the keys in the table as Kubernetes Secrets.

### Scope

- kore-nonprod only, the local proof cluster of the next marked sentence, and kore-local under [its section](#kore-local).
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
| `egress-mitm-ca-pool`  | `ate-system`                       | CA          | `ate-controller`                   |

A part gets a key only when the table names it. Each part mounts its Secret.
Only `ate-controller` reads one through the Kubernetes API, and only
`egress-mitm-ca-pool` by its name. The egress gateway of this install does not
read `egress-mitm-ca-pool`.

### Who makes the keys

- A Job named `substrate-pools` in the cluster makes each key.
- The Job never prints a key. No key goes into git or into a log. A key of
  kore-nonprod never goes to a runner or a workstation. The keys of the
  [local proof cluster](#the-local-proof-cluster) stay in that cluster.
- The Job can only create a Secret. It cannot read, change or delete one. So a
  second run keeps each key that exists.

### Who can read a key

The parts in the table can read it. So can each of these:

- a cluster administrator, and root on a node of the cluster
- a platform controller that already holds a read of all Secrets
- an identity that can get, list or watch Secrets in the namespace of the
  Secret
- each identity that can create a pod in the namespace of the Secret
- an identity that can run a command in a pod that mounts the Secret
- an identity that can add a debug container to that pod

`ate-idp-server` needs only the public keys. Agent Substrate mounts the full
pool there.

`atenet-egress` mounts only the entry `ca.crt` of the Secret `actor-id-ca-pool`,
which holds the certificate and no key.

### What the egress gateway may open

The egress gateway never opens the traffic to the hosts of the Claude sign-in and of the model, from any agent sandbox. It passes that traffic on by its host name, still encrypted. No agent sandbox trusts the CA of `egress-mitm-ca-pool` for these hosts. A test with a made-up value shows it, before the first real sign-in. If Agent Substrate runs with no opened traffic at all, kore-nonprod opens none.

### Copies of a key

On 2026-12-23, git configures no copy of these Secrets that leaves kore-nonprod.

- k3s keeps them in the SQLite file
  `/var/lib/rancher/k3s/server/db/state.db`, on the disk of the VM. k3s encrypts
  them there, as
  [its configuration](../../../../infra/hosts/vps/roles/k3s/templates/config.yaml.j2)
  sets. The key is on the same disk
  ([The k3s on-disk Secrets key is a second recorded exception to no plaintext on disk](../../secrets/decisions/0261-the-k3s-on-disk-secrets-key-is-a-second-recorded-exception-to-no-plaintext-on-disk.md)).
- The backup jobs are off in
  [the kore-nonprod environment](../../../../infra/environments/nonprod/environment.yaml):
  `database-backups`, `ledger-offsite-copy`, `certificate-capture` and
  `openbao`.
- [The k3s role](../../../../infra/hosts/vps/roles/k3s/tasks/main.yaml) copies
  the datastore before an upgrade only with `k3s_upgrade_window` on.
  [The play of the host](../../../../infra/hosts/vps/epyc.yaml) sets it off for
  kore-nonprod.
- With that setting on, each upgrade leaves a copy in
  `/var/lib/rancher/k3s/pre-upgrade-snapshots/`, on the same disk. The Secrets
  stay encrypted in it. root reads it. No task removes it.
- No task in git takes a snapshot of the VM.
- root on kore-epyc can read the disk of the VM. root can also take a snapshot
  by hand.
- Git does not show whether the host matches these files now. That is not known.
- Git does not show whether a person or a service copies the disk of the VM or of
  kore-epyc. That is not known.

### Rotate

Rotate each key after a suspected leak. Rotate a CA before its certificate is
300 days old. The certificate lives one year. Do a planned rotation only when
no agent sandbox runs. Each `kubectl` step uses `--context kore-nonprod`.

1. Get the approval of owner-main for the work in kore-nonprod.
2. Confirm that no agent sandbox runs. After a suspected leak, stop each one.
3. Delete the Secret of the key.
4. Run the Job again. It makes a new key and keeps each other key.
5. Restart each part that mounts the Secret.
6. Restart each pod that holds a certificate from the old CA.
7. Confirm that each part is ready and that one actor runs.

A rotation replaces the old key, so certificates and tokens of the old key
fail until each part restarts.

A rotation does not change a copy. An old copy of the datastore still holds the
old key.

### The exception to It just works

On 2026-12-25, owner-main approved this exception to
[It just works](../../../principles/platform/it-just-works.md). It covers a
rotation of the keys in [the table](#the-keys-and-their-readers) and of the
store keys of the record that follows.

[The object store keys that a Job makes for Agent Substrate in kore-nonprod are a recorded exception to secrets living only in the store](0361-the-object-store-keys-that-a-job-makes-for-agent-substrate-in-kore-nonprod-are-a-recorded-exception-to-secrets-living-only-in-the-store.md)

- The exception is for kore-nonprod only.
- A rotation stops the agent sandboxes for some minutes.
- The exception ends when the keys move to the secrets store. It ends on
  2027-03-31 at the latest.
- Rehearse the rotation steps of the two records on
  [a local cluster](#the-local-proof-cluster) by 2027-01-06.

### When it ends

The exception ends at the first of these events:

- The secrets store serves in kore-nonprod and can hold these keys. Then the
  store gets new keys and External Secrets makes each Secret. The change that
  moves the keys deletes the old ones.
- Kore removes Agent Substrate. The change that removes it deletes each Secret.
- 2027-03-31. Only owner-main can renew the exception. Without a renewal, the
  agent runtime lane removes Agent Substrate from kore-nonprod and deletes each
  Secret before that date, with the approval of owner-main.

### The local proof cluster

The limits below apply to each local cluster other than kore-local. kore-local has [its own section](#kore-local).

Owner-main permits a throwaway local cluster for the recorded proof, with these
limits:

- The same Job makes new keys there. A key of kore-nonprod never enters it.
- No person or program copies a key out of the cluster, prints it or logs it.
- Nothing outside the cluster trusts these keys.
- The cluster holds no real account, token or sign-in. The [one test of a move](0353-the-claude-sign-in-that-the-owner-makes-in-an-agent-sandbox-is-a-recorded-exception-to-no-token-enters-an-agent-sandbox.md#one-test-of-a-move-on-a-scratch-cluster) is the only exception.
- The cluster runs on one machine, which the proof names. Its disk holds the
  keys. root on the host, and each process that can get root, can read them.
- The API and each port of the cluster listen on the loopback address only.
- The cluster ends at most 24 hours after its start. The proof shows that no
  cluster, container or volume of the run stays.
- The keys die with the cluster.
- Before the start, the proof names the person who deletes the cluster. No
  cluster starts without one. That person deletes it within 24 hours.
- A guard refuses `k3d cluster delete` to an agent. No agent works around the
  guard.
- The run takes the lease `~/lanes/local.lease` and obeys the load limits.

Until 2027-01-06, the exception also covers one throwaway local cluster at a time
for the rehearsal of the rotation steps, with the same limits.

### kore-local

On 2026-12-28, the owner said yes to keep the internal keys of this record on kore-local, the k3d cluster named kore-local. Owner-main confirmed the yes with these limits. For the scope, read [kore-local starts Agent Substrate and agent-runtime by itself](0446-kore-local-starts-agent-substrate-and-agent-runtime-by-itself.md).

- Only kore-local. No other cluster takes these keys under this section.
- The 24-hour limit of the local proof cluster does not apply.
- The run checks that the API and each port of the cluster listen on the loopback address only.
- No key of kore-nonprod enters kore-local.
- No person or program copies a key out of the cluster, prints it or logs it.
- No real data, no real account, token or sign-in on the cluster.
- Nothing outside the cluster trusts these keys.
- The role agent-runtime-lead replaces each key at least every 30 days, with the Rotate steps of this record and `--context k3d-kore-local`. Steps 2 to 7 apply. Step 1 does not apply, because it asks for the approval of owner-main for kore-nonprod work.
- The end events of [When it ends](#when-it-ends) apply to kore-local too, and so does 2027-03-31.
- The role agent-runtime-lead deletes the Secrets of the keys table on kore-local, with `--context k3d-kore-local`, at the first end event of [When it ends](#when-it-ends). The deletion is due by 2027-03-31 at the latest. The Secrets are:
  - `service-dns-ca-pool`, `pod-identity-ca-pool` and `postgres-ca-pool` in `podcertificate-controller-system`
  - `actor-id-jwt-pool`, `actor-id-ca-pool` and `egress-mitm-ca-pool` in `ate-system`

kore-local has held these keys since 2026-12-25 18:32Z, longer than the 24 hours that this record gives a local proof cluster.

## Consequences

- The principle and [AGENTS.md](../../../../AGENTS.md) name this record as an
  exception.
- The record turns on no flag and changes no cluster.
- A person who can read a CA key can issue a certificate that the parts trust.
  The key of `egress-mitm-ca-pool` can read the traffic of an agent sandbox to
  the hosts that the egress gateway inspects.
- A later change that installs a part of the table adds its key to the Job. A
  key or a reader that the table does not name needs a new record.
- A rotation is not free of downtime.
  [The exception to It just works](#the-exception-to-it-just-works) records this.
