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
- One Secret, `agent-runtime-github-app`. Its one data key is
  `private-key.pem`.
- In kore-nonprod the Secret is in the namespace `agent-runtime--nonprod`, and
  in no other namespace. Owner-main chose this delivery namespace of
  kore-nonprod for the service. It is the namespace of the component in
  [agent-runtime runs on kore-nonprod as a platform component with one replica, for a limited time](0363-agent-runtime-runs-on-kore-nonprod-as-a-platform-component-with-one-replica-for-a-limited-time.md).
- Only the pod of the agent-runtime service mounts it.
- The mount is optional. So the service is ready without the Secret. A call
  that needs the key refuses and names the missing Secret.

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

Before the entry, the namespace `agent-runtime--nonprod` exists in kore-nonprod.
The platform component that installs the service makes it. So the entry comes
after that install.
The install also sets the value `caller.namespace` of
[the Substrate chart](../../../../infra/charts/platform-substrate/values.yaml) to
this name. The default of the chart is `agent-runtime`.

The owner does the part in the browser and names the path of the key file. An
agent session on the workstation of the owner prepares the command of one
reviewed script for the cluster part. It gives the command to the owner. The
owner starts the script in a terminal window of their own and types the answers
there.

No session drives that window or records its input. The session hears only
`Done` or the `STOPPED` line. No person and no session types a `kubectl` command
for the entry.

Owner-main chose the script on 2026-12-23. The script compares the fingerprints
at each entry, and a typed command does not.

The script is not a file of this repository. Before the first entry, owner-main
approves it. Then the agent runtime lane records it on the ticket of the owner
sittings,
[`feat(agent-runtime): a person signs in to Claude Code from the terminal of an agent sandbox, and a list shows each sandbox that waits for it`](https://github.com/corekraft/kore/issues/8474).
The record holds its name, its SHA-256 value and the place that keeps that file.
The session prepares the command only for the script with that value.

The installed image also holds the list of GitHub host names and the refusal of
redirects
([feat(agent-runtime): the service calls only the listed GitHub hosts and follows no redirect](https://github.com/corekraft/kore/issues/8924)).
Without both, the owner enters no key. The agent runtime lane gives the owner
the proof from the installed image before step 1.

1. The owner makes the key on GitHub and downloads its file.
2. The owner gives the session the path of the file, and nothing else of it. The
   session prepares the command with that path and gives it to the owner.
3. The owner starts the script in a terminal window of their own. The script
   works on the context `kore-nonprod` only, and stops on each other context.
4. Before it writes, the script shows the public key fingerprint of the file.
   It uses the form that GitHub shows. The owner compares it with the page of
   the App. The script writes only after the owner types that the two are equal.
5. If the Secret exists, the script reads it inside a pipe. It compares only the
   fingerprint with that of the file. When the two differ, it stops. It also
   stops when the two are equal and the annotation of step 8 holds another value.
   In each other case, an earlier run made the Secret, and the script goes on at
   step 8. It does not overwrite a Secret.
6. The script makes the Secret from the file. The key is never a command
   argument.
7. The script reads the Secret back inside a pipe and compares only the
   fingerprint. It puts no key text on a screen or a disk.
8. When the two fingerprints are equal, the script writes the fingerprint on the
   Secret, as the annotation `platform.kore.dev/key-fingerprint`. The value is
   not secret. When that write fails, the script stops and keeps the file.
9. Only then the script deletes the file and says so. When the fingerprints are
   not equal, it keeps the file and stops.

No person and no session makes a backup copy of the key. No agent opens, copies
or prints the file, and no agent sees the key.

After a failure, the session can prepare the command again, and the owner can
start the script again. When the script says that the namespace is not found, the
service is not installed yet.

A run can make the Secret and then stop before it deletes the file. Then the
session prepares the command again, and the owner starts the script with the same
file. At step 5 the fingerprints are equal, so the script finishes the entry. No
person deletes the Secret, and a new key is not necessary.

When the script stops at step 5, the Secret or its fingerprint annotation does
not match the file. Then follow the [Rotate](#rotate) steps. Their step 6 removes
the unused file and its key.

The owner makes the App and the repository only after this record is on `main`.

### The downloaded file

This exception also covers the downloaded file, from the download until the
script deletes it.

- The file is on the workstation of the owner.
- The owner, each program of the owner's account and an administrator of that
  workstation can read it.
- A sync or a backup of its folder can copy it. So the owner saves it in a folder
  that no service syncs or backs up.
- When the script fails and the owner stops the work, the owner deletes it.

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

These steps are also the way back from a wrong key or a leaked key. The owner
makes a new key and removes the old one on the page of the App.

A key is at most 90 days old. Rotate it before that age. Each `kubectl` step
uses `--context kore-nonprod` and `--namespace agent-runtime--nonprod`.

1. The owner makes a new key on GitHub and downloads its file.
2. The agent runtime lane deletes the Secret, with the approval of owner-main.
3. A session prepares the command of the script, and the owner starts it, as the
   entry steps say.
4. The lane restarts the service pod.
5. The lane confirms that one call with the new key succeeds.
6. The owner deletes each key on the page of the App except the key in the
   Secret. The owner also deletes each key file that the script did not delete.

After a leak, the owner makes the new key on GitHub and deletes the old key
there at once. This ends the leak. Then do steps 2 to 6. A copy of the
datastore can still hold an old key. GitHub refuses a key that the owner
deleted.

### When it ends

The exception ends at the first of these events:

- The secrets store serves in kore-nonprod and holds a new key.
- Kore removes the call that gives an agent sandbox its work by ticket number.
  That call uses the App
  ([feat(agent-runtime): a marked agent sandbox gets its work by ticket number only](https://github.com/corekraft/kore/issues/8519)).
- 2027-03-31. Only owner-main can renew the exception. Without a renewal, this
  end applies on that date.

At the first event, the store holds a new key. Then the owner deletes the old key
on the page of the App. At each other event, the owner deletes the App on GitHub.

The agent runtime lane deletes the Secret, with the approval of owner-main.

## Consequences

- The principle and [AGENTS.md](../../../../AGENTS.md) name this record as an
  exception.
- The record turns on no flag, makes no App and changes no cluster.
- A person who reads the key can write to the holding repository until the
  owner deletes the key on GitHub.
