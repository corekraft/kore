---
status: accepted
summary: A person can put one GitHub App private key into one Kubernetes Secret in kore-nonprod, for the agent-runtime service only, until 2027-03-31 at the latest.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0362: The GitHub App private key of agent-runtime is a recorded exception to secrets living only in the store

Owner-main chose this exception on 2026-12-23. Owner-main reads the exact head
of the change that adds this record before its merge. The request is
[`feat(agent-runtime): a marked agent sandbox gets its work by ticket number only`](https://github.com/corekraft/kore/issues/8519).

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines: [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). The principle allows a secret outside the store only when a recorded exception names it. This record is that exception.

## Context

agent-runtime writes to one private holding repository on GitHub. The write
needs a GitHub App and its private key. The secrets store is off in
kore-nonprod, so the store cannot hold the key now.

The key is a platform secret, not an application secret. So
[Application secrets never enter git, not even encrypted](../../secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md)
does not change. This key never goes into git.

## Decision

Permit one private key of one GitHub App as a Kubernetes Secret.

### Scope

- kore-nonprod only.
- One App, `kore-agent-runtime`, and one private key.
- One Secret, `agent-runtime-github-app`, in the namespace `agent-runtime--nonprod`.
  Its one data key is `private-key.pem`.
- Only the pod of the agent-runtime service mounts it.

### What the App may do

- The App has one installation: the private repository
  `corekraft/agent-runtime-holding`, with GitHub Actions off.
- Its permission is `contents: write`, and the `metadata: read` that GitHub
  adds to each App. It has no permission on issues.
- The App is not installed on `corekraft/kore`. The tickets and the source of
  kore are public, so the service reads them as public data with no token.
- GitHub limits such a read to a low rate. At the limit, the service starts no
  work.
- A new permission or a new repository needs a new record.

### Tokens

- No agent sandbox gets the private key.
- The service makes installation tokens. Each one lives one hour. Each one can
  act on the holding repository only, with `contents: write` only.
- The service keeps a token in memory only. It writes no token to a disk, a log
  or an answer.
- No person, agent or agent sandbox gets a token. A change that gives one to
  the egress gateway needs a new record.

### Entry of the key

Before the entry, the namespace `agent-runtime--nonprod` exists in kore-nonprod. The
platform component that installs the service makes it. So the entry comes after
that install.

The installed image also holds the list of GitHub host names and the refusal of
redirects
([feat(agent-runtime): the service calls only the listed GitHub hosts and follows no redirect](https://github.com/corekraft/kore/issues/8924)).
Without both, the owner enters no key. The agent runtime lane gives the owner
the proof from the installed image before step 1.

1. The owner makes the key on GitHub and downloads its file.
2. The owner makes the Secret from that file with this command:
   `kubectl --context kore-nonprod create secret generic agent-runtime-github-app --namespace agent-runtime--nonprod --from-file=private-key.pem=<file>`.
   The command takes the path of the file. The key is never a command argument.
3. The owner deletes the downloaded file.
4. The owner records which key the Secret holds, with this command:
   `kubectl --context kore-nonprod annotate secret agent-runtime-github-app --namespace agent-runtime--nonprod platform.kore.dev/key-fingerprint=<fingerprint> platform.kore.dev/key-created=<date>`.
   GitHub shows the fingerprint and the date of each key on the page of the App.
   Neither value is secret.

The owner can run step 2 again after a failure. When it says that the namespace
is not found, the service is not installed yet. When it says that the Secret
exists, the owner follows the [Rotate](#rotate) steps.

No agent sees the key. The owner makes the App and the repository only after
this record is on `main`.

### The downloaded file

This exception also covers the downloaded file, from step 1 to step 3.

- The file is on the workstation of the owner.
- The owner, each program of the owner's account and an administrator of that
  workstation can read it.
- A sync or a backup of its folder can copy it. So the owner saves it in a folder
  that no service syncs or backs up.
- The owner also deletes it when step 2 fails and the owner stops the work.

### Who can read the key

The pod of the service can read it. So can each of these:

- a cluster administrator, and root on a node of the cluster
- a platform controller that already holds a read of all Secrets
- an identity that can get, list or watch Secrets in the namespace
  `agent-runtime--nonprod`
- each identity that can create a pod in the namespace `agent-runtime--nonprod`
- an identity that can run a command in the pod that mounts the Secret
- an identity that can add a debug container to that pod

### Copies of the key

On 2026-12-23, git configures no copy of this Secret that leaves kore-nonprod.

- k3s keeps it in the SQLite file `/var/lib/rancher/k3s/server/db/state.db`, on
  the disk of the VM. k3s encrypts it there, as
  [its configuration](../../../../infra/hosts/vps/roles/k3s/templates/config.yaml.j2)
  sets. The key of that encryption is on the same disk
  ([The k3s on-disk Secrets key is a second recorded exception to no plaintext on disk](../../secrets/decisions/0261-the-k3s-on-disk-secrets-key-is-a-second-recorded-exception-to-no-plaintext-on-disk.md)).
- The backup jobs are off in
  [the kore-nonprod environment](../../../../infra/environments/nonprod/environment.yaml).
- [The k3s role](../../../../infra/hosts/vps/roles/k3s/tasks/main.yaml) copies
  the datastore before an upgrade only with `k3s_upgrade_window` on.
  [The play of the host](../../../../infra/hosts/vps/epyc.yaml) sets it off for
  kore-nonprod.
- With that setting on, each upgrade leaves a copy in
  `/var/lib/rancher/k3s/pre-upgrade-snapshots/`, on the same disk. The Secret
  stays encrypted in it. root reads it. No task removes it.
- No task in git takes a snapshot of the VM.
- root on kore-epyc can read the disk of the VM. root can also take a snapshot
  by hand.
- Git does not show whether the host matches these files now. That is not known.
- Git does not show whether a person or a service copies the disk of the VM or
  of kore-epyc. That is not known.

### Rotate

A key is at most 90 days old. Rotate it before that age. Each `kubectl` step
uses `--context kore-nonprod`.

1. The owner makes a new key on GitHub.
2. The owner deletes the Secret and makes it again, as the entry steps say.
3. The owner restarts the service pod.
4. The owner confirms that the service is ready.
5. The owner deletes the old key on GitHub.

After a leak, the owner deletes the key on GitHub first, then does the other
steps. A copy of the datastore can still hold an old key. GitHub refuses a key
that the owner deleted.

### When it ends

The exception ends at the first of these events:

- The secrets store serves in kore-nonprod and holds a new key.
- Kore removes the call that gives an agent sandbox its work by ticket number.
  That call uses the App
  ([feat(agent-runtime): a marked agent sandbox gets its work by ticket number only](https://github.com/corekraft/kore/issues/8519)).
- 2027-03-31. Only owner-main can renew the exception. Without a renewal, this
  end applies on that date.

In each case, the owner deletes the old key on GitHub. The agent runtime lane
deletes the Secret, with the approval of owner-main.

## Consequences

- The principle and [AGENTS.md](../../../../AGENTS.md) name this record as an
  exception.
- The record turns on no flag, makes no App and changes no cluster.
- A person who reads the key can write to the holding repository until the
  owner deletes the key on GitHub.
