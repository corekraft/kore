---
status: accepted
summary: One write key for kore-nonprod and one for kore-prod may sit in one Kubernetes Secret each, each for its own bucket only (kore-backups for kore-prod, and kore-backups-nonprod for kore-nonprod once a required later change is on main), until the secrets store serves the key or 2027-03-31.
date: 2026-12-24
last-verified: 2026-12-24
---

# ADR 0397: The backup write key is a recorded exception to secrets living only in the store

The owner said yes to this exception on 2026-12-24. Owner-main passed the answer on.

Source: [`docs/domains/data-protection/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Request: [A database with its own backup target has no allowed key source: refuse its write command and its restore until one exists](https://github.com/corekraft/kore/issues/8927). Its research names the key source. This record is the last way that this research names. The owner decided it.

Refines: [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md) allows a secret outside the store only when a recorded exception names it. This record is that exception.

Refines: [The off-host backup target is a Cloudflare R2 bucket locked for 13 days and expired at 14](0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md). That record says: "That key replaces the write-only credential." It also says: "Declaring it as kind `off-host` with these buckets, and the box key's sops document, are separate changes." On 2026-12-24 owner-main ordered that a person withdraws the vps key and makes no new one. The reason is that no key of the vps may reach the bucket that holds the kore-prod backups.

Refines: [The captured certificate Secret is a recorded exception to secrets living only in the store](0303-the-captured-certificate-secret-is-a-recorded-exception-to-secrets-living-only-in-the-store.md). This record adds conditions because a key holder can add an object that looks like a certificate copy of its own cluster.

Refines: [The Sealed Secrets controller seals the backup write key and the DNS-01 token for nonprod and prod](../../../decisions/0272-the-sealed-secrets-controller-seals-the-backup-write-key-and-the-dns-01-token-for-nonprod-and-prod.md). While this exception holds, the backup write key of kore-nonprod and kore-prod is not sealed into git. The reason is that the owner answered on 2026-12-24 that each key is never in git. The DNS-01 part of that record stays.

A person writes each Secret by hand on kore-nonprod and kore-prod. This is an exception to the owner direction of 2026-12-12. The direction is in [Decision: Which route carries a merge to main to kore-nonprod and kore-prod through Argo CD alone?](https://github.com/corekraft/kore/issues/5136). That direction says that no person converges these clusters by hand. The exception holds only while this key exception holds, because the secrets store cannot serve the key to these jobs yet.

## Context

The database backup job of prod will write its backups to `kore-backups`, once its flags are on. The nonprod environment file still names `kore-backups`, with 14 copies, until a later change names `kore-backups-nonprod`. The daily snapshot of the secrets store on prod is ticket [Snapshot OpenBao daily, encrypted, to the backup target](https://github.com/corekraft/kore/issues/1659). It will write to `kore-backups`, once its flags are on.

Both need a write key. The secrets store cannot serve that key to these jobs yet. So the key sits outside the store, and this record names it.

## Decision

### Keys

- One write key for kore-nonprod. One write key for kore-prod. No other write key serves these jobs.
- Each key has the level Object Read and Write. Each key covers only its own bucket. The key of kore-prod will cover `kore-backups`. The key of kore-nonprod will cover `kore-backups-nonprod`, once the required later change listed under Order of entry is on main. Until that change is on main, the nonprod environment file still names `kore-backups` with 14 copies.
- Each key lives in one Kubernetes Secret, named `backup-write`, in the namespace `kore-backup`, on its own cluster.
- The same Secret also holds the address of the backup target. The command must write the key and the address in one step. Today it writes only the key. The ticket [The backup job reads the address of the backup target from its Secret](https://github.com/corekraft/kore/issues/8950) sets this requirement. This record does not write that address.
- A person writes each Secret with `kore backup write-credential`, which reads the key from standard input. No key enters git. No file holds a key.
- A person makes a new key every 90 days. A person also makes a new key at once after a suspected exposure.
- After the new key works, a person revokes the old key. After a suspected exposure, a person revokes the old key at once.

### Uses

- The database backup job will use its key, once its flag is on.
- The daily snapshot of the secrets store on prod will use its key from its first run. The snapshot job will read this one Secret and will make no copy of it.
- This exception gives no database its own bucket, path or key. [A database with its own backup target has no allowed key source: refuse its write command and its restore until one exists](https://github.com/corekraft/kore/issues/8927) will refuse them. Backups of Flagger of prod will go into `kore-backups`. Backups of Flagger of nonprod will go into `kore-backups-nonprod`, at the usual path, once that bucket is on main. The reason is that an own key is one more key outside the secrets store, and an own path needs code. The usual path needs neither.
- This replaces the Flagger part of [Flagger has its own backup bucket](0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md#refinement-2026-12-23-flagger-has-its-own-backup-bucket). That refinement is part of [The off-host backup target is a Cloudflare R2 bucket locked for 13 days and expired at 14](0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md). The refinement [Flagger has no own backup bucket](0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md#refinement-2026-12-24-flagger-has-no-own-backup-bucket) states the change.
- This record covers no read key. A restore must read its read key from standard input, as [A restore reads the read key from stdin, with no file in git](https://github.com/corekraft/kore/issues/8935) sets.

### Limits

- The cost limit is 1 US dollar each month for the whole R2 account, not for each key.
- A warning must come at 4 GB for both buckets together. The ticket [A warning when a backup bucket grows faster than expected](https://github.com/corekraft/kore/issues/8934) builds it.
- The warning counts both buckets together. It names the cluster whose bucket grows.
- Each cluster writes under its own environment prefix inside its bucket. [`Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller`](0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md) sets that layout.
- Nonprod copies end at 3 days. Prod copies end at 14 days.
- When the measured size goes above 5 GB, a person asks the owner again.

### Order of entry

Before a person makes a key, each of these must be on main:

- this record;
- [A database with its own backup target has no allowed key source: refuse its write command and its restore until one exists](https://github.com/corekraft/kore/issues/8927);
- the refusals and the documents of the same ticket, which say why;
- [A restore proves that a dump is ours before it uses it](https://github.com/corekraft/kore/issues/8933);
- [A warning when a backup bucket grows faster than expected](https://github.com/corekraft/kore/issues/8934), which warns at 4 GB for both buckets together;
- [A restore reads the read key from stdin, with no file in git](https://github.com/corekraft/kore/issues/8935);
- [The backup job reads the address of the backup target from its Secret](https://github.com/corekraft/kore/issues/8950);
- the change that opens `kore backup write-credential` on kore-nonprod and kore-prod. Until that change, the command does not open for these two clusters.
- [An alarm speaks when a database backup is missing, within 1.5 days on kore-nonprod](https://github.com/corekraft/kore/issues/8983). Owner-main ruled that no person makes a backup key for any environment until this ticket is on main. Its alarm covers kore-nonprod and kore-prod.

Dated note, 2026-12-24: the owner answered that kore-nonprod gets its own bucket, `kore-backups-nonprod`, kept 3 days. Each key covers only its own bucket.

Before a person makes the kore-nonprod key, each of these must be on main:

- the OpenTofu bucket `kore-backups-nonprod`, with a 2-day lock and a 3-day end;
- the nonprod environment file, which names `kore-backups-nonprod` in place of `kore-backups`;
- a retention schema that permits 3 daily copies for nonprod, in place of the fixed 14.

[A restore of the secrets store proves that a snapshot is ours before it uses it](https://github.com/corekraft/kore/issues/8970) must be on main before prod writes a snapshot.

[Add the certificate restore step from the off-box backup behind a flag that is off](https://github.com/corekraft/kore/issues/6306) must be on main before a restore uses a copy.

Before a person makes the kore-prod key, no key of the vps reaches the bucket `kore-backups`.

After that, kore-nonprod must get its key, the `database-backups` flag, and one full restore test. Prod must come after that.

### Who can read the key

Nobody checked a live cluster. Each line below comes from the source named with it, or from a chart at the version that [the chart cache lock](../../../../infra/catalog/chart-cache.lock.json) pins. Each reader below can read the whole Secret, so each can also read the address of the backup target.

- The pods of the database backup job and of the snapshot job. Each mounts the Secret.
- A cluster administrator, and root on a node of the cluster.
- A cluster-wide binding of a role that [the admission policy](../../../../infra/policies/gatekeeper/constraints/korerbac.yaml) allows to read all Secrets. Each role below has such a binding at the pinned chart defaults:
  - `external-secrets-controller`, bound to the service account `external-secrets` in `external-secrets`;
  - `external-secrets-cert-controller`, bound to the service account `external-secrets-cert-controller` in `external-secrets`;
  - `cert-manager-cainjector`, bound to the service account `cert-manager-cainjector` in `cert-manager`;
  - `cert-manager-controller-issuers`, `cert-manager-controller-clusterissuers`, `cert-manager-controller-certificates`, `cert-manager-controller-orders` and `cert-manager-controller-challenges`, each bound to the service account `cert-manager` in `cert-manager`;
  - `cloudnative-pg`, bound to the service account `cloudnative-pg` in `cnpg-system`;
  - `crossplane:system:aggregate-to-crossplane`, which the ClusterRole `crossplane` aggregates. That ClusterRole is bound to the service account `crossplane` in `crossplane-system`;
  - `gatekeeper-manager-role`, bound to the service account `gatekeeper-admin` in `gatekeeper-system`;
  - `istiod-clusterrole-istio-system`, bound to the service account `istiod` in `istio-system`;
  - `istio-reader-clusterrole-istio-system`, bound to the service account `istio-reader-service-account` in `istio-system`;
  - `policy-controller-webhook`, bound to the service account `policy-controller-webhook` in `cosign-system`.
- Sealed Secrets. Its chart binds the ClusterRole `secrets-unsealer` cluster-wide. The role gets, lists and watches all Secrets. The binding names the service account `sealed-secrets` in `sealed-secrets`. The values file sets no RBAC value that changes this.
- Argo CD. Its chart binds two ClusterRoles cluster-wide. The ClusterRole `argocd-server` gets every resource. The ClusterRole `argocd-application-controller` has every verb on every resource. The bindings name the service accounts `argocd-server` and `argocd-application-controller` in `argocd`. The [values file](../../../../infra/environments/common/values/argocd.yaml) sets no RBAC value, so the chart defaults apply.
- Crossplane RBAC manager. The service account `rbac-manager` in `crossplane-system` holds the ClusterRole `crossplane-rbac-manager`. That role holds `bind` and `escalate` on ClusterRoles, and every verb on ClusterRoleBindings. So it can bind any role, including a role that reads all Secrets. Source: Crossplane 2.4.3, `templates/rbac-manager-clusterrole.yaml` lines 107 to 120, and `templates/rbac-manager-clusterrolebinding.yaml`.
- Providers that the RBAC manager binds. The service account of `provider-keycloak`, which nonprod and prod install, is one of them. The rules of its binding come from the provider package and from the RBAC manager. Neither is in this repository, so this record does not say whether those rules read Secrets. Source: [the prod values of the provider](../../../../infra/environments/prod/values/mirror/keycloak-provider.yaml).
- OpenTelemetry operator. The service account `opentelemetry-operator` in `opentelemetry-operator-system` is bound cluster-wide to the ClusterRole `opentelemetry-operator-manager`. That role gets, lists and watches Secrets, and it can create ClusterRoles and ClusterRoleBindings. Source: [the component](../../../../infra/catalog/components.yaml) for nonprod and prod, and opentelemetry-operator 0.129.0 in [the chart cache lock](../../../../infra/catalog/chart-cache.lock.json), `templates/clusterrole.yaml` lines 156 to 171, and `templates/clusterrolebinding.yaml`.
- An identity that can create a RoleBinding in `kore-backup`, or a ClusterRoleBinding anywhere, can grant itself a role that reads Secrets there.
- An identity that can get, list or watch Secrets in `kore-backup`. This includes each subject of a binding above. It also includes each subject bound to the built-in roles `admin`, `edit` or `cluster-admin` in `kore-backup`.
- An identity that can create a pod in `kore-backup`, run a command in one, or add a debug container. The service account `kore-backup-watcher` can create Jobs in `kore-backup`, and a Job creates a pod. The service account `argocd-application-controller` can create pods and run commands in pods in any namespace.

### When it ends

The exception ends at the first of these events:

- the secrets store delivers the key;
- 2027-03-31.

When it ends, a person revokes each key and deletes each `backup-write` Secret.

## Consequences

- [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md) and [AGENTS.md](../../../../AGENTS.md) name this record as an exception.
- This record turns on no flag, makes no key and changes no cluster.
- A person who holds a write key can write to its own bucket until a person revokes that key. That person can also read the address of the backup target.
- A stolen nonprod key reaches only nonprod copies. The holder can read their ciphertext and can add objects.
- The holder of a stolen nonprod key can change or delete an object after 2 days. The holder can no longer reach a prod copy.
- The prod key will still reach the prod certificate copies.
- A read gives no plain data, because each writer encrypts its dump or snapshot before the upload. [The off-host backup target is a Cloudflare R2 bucket locked for 13 days and expired at 14](0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md) states this for backups.
- [Snapshot OpenBao daily, encrypted, to the backup target](https://github.com/corekraft/kore/issues/1659) states this for snapshots.
- Once `kore-backups-nonprod` is on main, a holder of the nonprod key can add objects to that bucket only.
- That is why [A restore proves that a dump is ours before it uses it](https://github.com/corekraft/kore/issues/8933) must be on main before the nonprod key.
- Each bucket will take the certificate copies of its cluster, once the capture flag is on. Each copy sits under the prefix `certificate-capture`. The rule is in [The captured certificate Secret is a recorded exception to secrets living only in the store](0303-the-captured-certificate-secret-is-a-recorded-exception-to-secrets-living-only-in-the-store.md).
- The buckets also take the canary objects.
- The copies are age ciphertext, so the key gives no plain data.
- A prod key can delete or overwrite a prod object older than its 13-day lock. The lifecycle ends each prod object at 14 days.
- A nonprod key can delete or overwrite a nonprod object after 2 days. The lifecycle ends each nonprod object at 3 days.
- A holder of the nonprod key can add an object that looks like a nonprod certificate copy.
- No restore command reads a certificate copy today. The capture flag is off on nonprod and prod.
- The owner answered the bucket question on 2026-12-24.
- The capture flag stays off on kore-nonprod and kore-prod until a restore proves that a copy is ours.
- [Add the certificate restore step from the off-box backup behind a flag that is off](https://github.com/corekraft/kore/issues/6306) must prove that a copy is ours.
- [Add the certificate restore step from the off-box backup behind a flag that is off](https://github.com/corekraft/kore/issues/6306) must also solve the end of each copy. The end is 3 days on kore-nonprod and 14 days on kore-prod.
- The flag goes on only after that.
- The capture takes its key from an encrypted file in git today. This record forbids that.
- kore-nonprod and kore-prod have no such file.
- This record names no key source for the capture.
- The capture flag stays off until a change gives the capture an allowed key source.
- The change is [Certificate capture takes its write key from an allowed source, not from a file in git](https://github.com/corekraft/kore/issues/8989).
- The change must be on main before the capture flag goes on.
- A copy that ends before the next copy comes is no backup.
- Each environment has its own working recipient. [.sops.yaml](../../../../.sops.yaml) lists them.
- The shared second recipient is the recovery recipient of [`Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller`](0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md), whose private part is on no server.
- What the nonprod key holder can read, that person cannot open with anything that is on nonprod.
- Git does not show every subject that holds a binding in a cluster. The list above shows only what the sources show.
