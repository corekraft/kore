# Registry: Backup, Restore, Garbage Collection, and Signatures

Operational facts about the internal registry (`oci-registry`, namespace
`kore-registry`; [Authenticate and authorize the internal registry with a proxy sidecar](../domains/images/decisions/0034-registry-authentication-and-authorization.md),
[Serve the internal registry over TLS and verify it everywhere](../domains/images/decisions/0058-registry-transport-tls.md)). Commands are written
as `kore ...`; see the [operator guide](../guides/operator.md) for how to run
them.

## What the registry holds

The image store is a 10Gi claim on `kore-standard` labelled
`platform.kore.dev/retention=Delete`. It is **rebuildable cache**, not a source
of truth: the source is the repository (application Dockerfiles, the release
image lock, and the platform image lock) and the signing key's lifetime equals
the cluster's ([Deliver locally signed images by digest into the local cluster](../domains/images/decisions/0015-local-signed-image-delivery.md)).
`cluster destroy` never treats it as retained data.

## Backup

There is none, by design, for the local profile.

**Gap:** no `kore` command backs up or restores the registry store, and no
schedule exists. Recovery is a rebuild (below). A managed registry's backup,
replication, and retention belong to its provider (plan: Managed cluster).

## Restore and disaster recovery

| Loss                           | Recovery                                                                                                                         |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Registry pod or its claim      | `kore platform up --environment local` recreates the release; `kore local up` rebuilds, republishes, re-signs, and redeploys.    |
| The whole profile              | `kore local up --environment local` on a fresh profile; restore retained data afterwards with `kore data restore`.               |
| Registry credentials leaked    | `kore registry rotate-credentials --environment local --yes` ([Rotate the registry credentials with an ordered, resumable command](../domains/images/decisions/0055-registry-credential-rotation.md)).    |
| Registry certificate or CA     | See [trust roots and rotation](trust-and-rotation.md#registry-certificate-and-ca).                                               |
| Signing key lost with the node | The key is a cluster Secret; a fresh `kore local up` generates a new one and re-signs every image. No old signature is reusable. |

Recovery objective for the local profile: **RPO** is "the last git commit" for
images (nothing in the store is unique) and "the last `kore data export`" for
databases; **RTO** is one `kore local up` (minutes, dominated by image builds
and controller rollouts). These are expectations for a developer machine, not
tested objectives.
**Gap:** no restore test measures them (plan Step 15, "Add backup schedules,
restore tests, and recovery objectives").

## The vps registry

On `vps` the registry is still a cache: it holds nothing unique and has no
backup of its own ([The box is rebuilt from git, GHCR and backups under a recovery hold](../decisions/0156-the-box-is-rebuilt-from-git-ghcr-and-backups-under-a-recovery-hold.md)).

- **Images come from GHCR, by digest.** The app images, their signatures
  included, are copied from GHCR into the vps registry. A rebuild copies again:
  every digest a current record names, plus the revert targets the retention rule
  keeps. GHCR must keep those versions. A GitHub outage during a rebuild halts the
  copy, as it halts app delivery. **Planned**: the copy is the controller's step
  of kore platform up --environment vps --recover, which is not built yet.
- **Credentials and the CA are regenerated.** The registry's push and read
  credentials and its CA are made again on install and never backed up. After a
  rebuild, k3s must trust the new CA. The k3s role reads it from the registry's
  Secret with no by-hand step, gated by the `k3s-registry-trust` flag, in the
  [host README](../../infra/hosts/vps/README.md#trusting-the-in-cluster-registry).
- **The order.** The registry is installed by the platform, then the image copy
  runs before apps sync. The full order is in [rebuilding the box](rebuild-the-box.md),
  steps 8 to 12.

## Data export and restore

Retained databases are the only data worth backing up. `kore data export
--environment local` writes an age-encrypted, digest-manifested dump to the
ignored `.kore/exports/<environment>/`; `kore data restore --environment local
--from <file> --identity <age key>` loads it into a fresh profile and refuses a
database that already holds tables unless `--overwrite-data --yes` is given
([Local export and restore of retained data](../domains/data-protection/decisions/0029-local-export-and-restore.md)).
**Gap:** no schedule runs exports; they are manual. Keep the age identity off
the machine that holds the exports.

## Garbage collection

**Gap:** the registry does not enable storage deletion
(`REGISTRY_STORAGE_DELETE_ENABLED` is not set in
[`infra/charts/oci-registry/templates/all.yaml`](../../infra/charts/oci-registry/templates/all.yaml)),
so manifests cannot be deleted through the API and `registry garbage-collect`
would free nothing. No `kore` command does garbage collection. The supported way
to reclaim space is to recreate the registry claim or the profile and republish
(`kore local up`). Watch the claim with `kubectl --context kore-local --namespace
kore-registry get pvc`; `kore platform status` does not report its usage.

With the `registry-tag-pruning` flag on and the `registry-revert-keep` flag on
(both off in every overlay), `kore local up` spares, whatever their per-run
tags' age, every digest a revert needs
([Rollback goes through the release owner and host maintenance never drains](../domains/platform-releases/decisions/0153-rollback-goes-through-the-release-owner-and-host-maintenance-never-drains.md)):
each service's last three distinct digests in the release lock's git history
(`infra/catalog/images.lock.json`), every digest still soaking, and the
`.sig` and `.att` tags of each kept digest. Until activation is recorded
(#1485), every digest the lock history names counts as soaking. A shallow
checkout refuses the prune, because its history is incomplete.

## Signature retention

- A signature is a `sha256-<digest>.sig` tag in the same repository as the image.
  It lives and dies with the store: there is no separate signature store.
- Local signatures carry no Rekor entry, so there is no transparency log to
  retain or search ([Deliver locally signed images by digest into the local cluster](../domains/images/decisions/0015-local-signed-image-delivery.md)).
- Release signatures (keyless) are recorded by Sigstore's public log; the
  accepted identity is pinned in the environment overlay
  ([signing and keys](signing-and-keys.md)).

## Immutable tags and the digest policy

- **Deployment is by digest only.** `kore app up` deploys the exact digest it
  verified; a tag is never resolved at deploy time, and `kore validate` rejects
  an unpinned platform image. The `image-inventory` row in `kore platform
status` classifies every running image (internal digest, approved upstream
  digest, seed, tag-only, unknown) and `imageInventory` in the overlay chooses
  `audit` or `enforce` ([Inventory running platform images before the gate opens](../domains/images/decisions/0056-platform-image-inventory.md)).
- Retagging an image cannot change what runs, because the policy matches the
  signed digest. **Gap:** the registry proxy does not forbid overwriting a tag
  (only `kore-push` may write, and Kore is its only writer); registry-level tag
  immutability is not configured.
- The local release lock `infra/catalog/images.lock.json` is in git. What may
  change it depends on the digest; see
  [the local release lock](#the-local-release-lock).

## The local release lock

The entries of `infra/catalog/images.lock.json` do not all hold the same kind of
digest:

| Entry       | Its digest                                        | Who may edit it                                                                                                         |
| ----------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `reference` | Written by a local build, signer `local-kore-key` | No one by hand from a local build. A person replaces it only from a release's `images.lock.json`, in a reviewed change. |
| `grants`    | A placeholder of 64 zeros that names no image     | No one by hand from a local build. The placeholder stays until a release replaces it, in the same way.                  |

No entry holds a digest that a release signed. When one does, a person may edit
it only from a release's `images.lock.json`, in a reviewed change
([accepting a new tag](signing-and-keys.md#release-identity-rotation-accepting-a-new-tag)).

`kore local up` never writes this file. It builds each image and records the
built digest in
`.kore/state/environments/local/local-images.lock.json`, which is not in git, and
deploys that digest. No one copies a digest from there, or from any other local
build, into the committed lock: release automation does not vouch for it
([the placeholder digest of Grants](../domains/images/decisions/0443-the-placeholder-digest-of-grants-in-the-local-image-lock-stays-and-local-up-deploys-only-the-built-digest.md)).
