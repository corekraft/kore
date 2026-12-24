---
status: accepted
summary: The off-host backup target is Cloudflare R2 buckets from a person-applied OpenTofu stack with no backend: kore-backups for the prod database backups, including the prod Flagger backups, kore-stage-ledger for the stage-ledger copy, and kore-flagger-backups, which the OpenTofu code still declares until a later change removes it; a required later change adds kore-backups-nonprod for the nonprod database backups, locked for 2 days and expired at 3, and the stack does not declare it yet; prod objects are locked for 13 days and expired at 14; R2 has no write-only key, so each writer holds an Object Read & Write key limited to its bucket, and the lock, not the key, is what stops a delete.
date: 2026-12-08
last-verified: 2026-12-08
---

# ADR 0237: The off-host backup target is a Cloudflare R2 bucket locked for 13 days and expired at 14

This record refines [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md).
That record did not pick the provider, and it gave the box a write-only credential.
It builds on [One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records](../../names-certificates/decisions/0163-one-cloudflare-zone-holds-the-platform-domain-opentofu-owns-fixed-records-and-external-dns-owns-route-records.md).
It uses the same Cloudflare account and the same rules for a person-applied stack.

## Status

Accepted on 2026-12-08 by the owner, in a working session. The owner chose
Cloudflare R2, made by OpenTofu. The owner asked that objects expire after 14
days, because no service with data is live yet. The owner then accepted the
13-day lock and the Object Read & Write box key. That key replaces the
write-only credential.

The advisor amended the record on 2026-12-12. See the refinement below.

## Context

The backup decision asks for an S3-compatible bucket outside the box's failure
domain. The bucket has object lock. The box has a credential that creates
objects, but never deletes or overwrites them. The owner already holds the
Cloudflare account for the platform zone, and an OpenTofu token for it.

R2 differs from S3 in two ways that matter here. R2 has bucket lock rules, which
retain objects by prefix and age. S3 has Object Lock instead. R2 keys have four
fixed levels: Admin Read & Write, Admin Read only, Object Read & Write and Object
Read only. R2 has no write-only level.

## Decision

- **The provider is Cloudflare R2.** Three buckets, in the same account as the
  platform zone: `kore-backups` for the database backups,
  `kore-stage-ledger` for the stage-ledger copy, and `kore-flagger-backups`
  for the Flagger backups. The repository fixes the names.
  R2 bucket names are per account, and the names reveal nothing.
- **A separate stack, `infra/tofu/stacks/backup-bucket`.** Not the zone stack,
  because the buckets belong to data protection. Applying the zone stack has its
  own first-run steps.
- **The stack's rules.** The stack follows the zone stack's rules. A person
  applies it, never CI or an agent. It has no backend. Git ignores its local
  state, which holds only public facts.
- **Pins.** The provider version matches the zone stack's version. The account
  id is a run-time value with no default. Each bucket carries `prevent_destroy`.
- **Lock.** Each bucket has one lock rule. The rule locks every object for 13
  days from its upload.
- **Lifecycle.** Each bucket has one lifecycle rule. The rule deletes every
  object 14 days after its upload, and it aborts a multipart upload older than
  one day. The lock must end before the expiry, or R2 cannot delete the object.
  Each bucket keeps the newest 14 daily copies, as the backup decision asks, so
  retention needs no prune key.
- **Writer keys.** Each writer holds an Object Read & Write key, limited to its
  bucket. That is the narrowest R2 level that can write.
- **Reads.** The box key can read and list `kore-backups`. Every object is
  age-encrypted to public recipients only, so a read gives no plaintext. A key
  can delete or overwrite only an object older than 13 days, and the lifecycle
  deletes that object one day later anyway.
- **Other keys.** The controller holds an Object Read only key for restores. The
  stage-ledger copy holds its own Object Read & Write key, limited to
  `kore-stage-ledger`. A person makes every key by hand, after its bucket
  exists. OpenTofu creates no key.

## Consequences

- `kore backup policy` prints an S3 policy that R2 cannot apply. The R2 key
  level and the lock replace it for this target.
- Expiry is by age, not by count. If the backup job stops, R2 still deletes
  each object at 14 days, so each bucket is empty 14 days after the last
  success. The missed-job alert of the backup decision is what catches a
  stopped job, long before that.
- The 14-day expiry is for the time before a service with data is live. A
  longer window is a change to this stack and to this decision.
- The three buckets use the free 10 GB of the account. The owner's ceiling is 1
  US dollar each month. The stack README sets out the size watch.
- The vps overlay still declares no `backup.target`. Declaring it as kind
  `off-host` with these buckets, and the box key's sops document, are separate
  changes.

## Refinement, 2026-12-12: the stage-ledger copy has its own bucket

The stage-ledger copy needs a bucket of its own. A token scope is per bucket.
A key that writes the ledger copy cannot also write the database backups. So the
copy needs its own bucket and its own key. The advisor decided this on
2026-12-12, in the ticket
[Declare the R2 buckets for the database backups and the stage ledger in OpenTofu](https://github.com/corekraft/kore/issues/3630).

No second database backup bucket exists. The database backups stay in
`kore-backups` alone. The ledger bucket uses the same rules as `kore-backups`:
a 13-day lock, a 14-day expiry, no jurisdiction and `prevent_destroy`. The
ticket's first draft asked for 30-day rules and the `eu` jurisdiction. The
advisor kept the 13-day lock and the 14-day expiry, and no jurisdiction. The
30-day rules and the `eu` jurisdiction do not apply.

## Refinement, 2026-12-23: Flagger has its own backup bucket

The owner asked on 2026-12-23 for an R2 bucket for Flagger. So a second database
backup bucket exists: `kore-flagger-backups`. This replaces the sentence "No
second database backup bucket exists" for Flagger only. The bucket uses the same
rules as `kore-backups`: a 13-day lock, a 14-day expiry, no jurisdiction and
`prevent_destroy`. It has its own key.

This section also refines the point "Layout and manifest" of [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md). The reason is that the owner wants the bucket to show which organization, suborganization and service own a backup.

The owner set the path as `org/suborg/svc/svc-name/` and then a Hive-style part.
For the Flagger database, an object has this path:

`corekraft/platform/svc/flagger/environment=<env>/database=<db>/date=<YYYY-MM-DD>/<UTC timestamp>.sql.age`

R2 has no folders, so the path exists when the first object is written.
`database=` is the name of the database claim, which is the CloudNativePG
cluster. The PostgreSQL database is always `app`, so its name would tell
nothing. The path does not name the namespace. The manifest beside the object
names it, and a restore reads it there.

The backup job uses this path for a database whose entry in the job names a
`servicePath`: an organization, a suborganization and a service. Each other
database keeps
`<environment>/<namespace>/<cluster>/<database>/<UTC timestamp>.sql.age`.
`kore data restore --from` accepts both paths. `kore backup prune` lists only the
keys that start with the environment, so it does not find a service path. R2
expires those objects at 14 days, so they need no prune.

The overlay gives a database its own bucket with an entry in
`backup.databaseTargets`. The entry names the database claim, the bucket, the
Secret that holds the key of that bucket, and the service path. The endpoint,
the region, the path style and the kind come from `backup.target`. So a service
path and an own bucket always go together.

- **The key.** The job mounts the Secret of each entry as files. The key is in no
  argument and in no log. When the Secret is missing, the backup of that database
  fails by name, and the other databases are still backed up. The job never
  writes that database to the shared bucket instead.
- **Restore.** `kore data restore` finds the bucket of a service path through the
  entry. It reads with the credential `<Secret name>-read` of the controller, as
  it does for the shared bucket. A service path with no entry is refused.
- **The write key.** `kore backup write-credential --database <claim name>`
  applies the Secret of the entry from stdin.

No environment declares an entry yet, and `database-backups` is off.

## Refinement, 2026-12-24: Flagger has no own backup bucket

On 2026-12-24 the owner answered that Flagger backups go into `kore-backups`, at the usual path. Flagger gets no own bucket, no own path and no own key. This replaces the Flagger part of the refinement of 2026-12-23. That part named the bucket `kore-flagger-backups`, its own key and the service path of the Flagger database.

The reason is that an own key is one more key outside the secrets store, and an own path needs code. The usual path needs neither.

A later change takes the bucket `kore-flagger-backups` out of the OpenTofu code. This refinement does not make that change.

## Refinement, 2026-12-24: kore-nonprod has its own bucket

On 2026-12-24 the owner answered that kore-nonprod gets its own bucket, `kore-backups-nonprod`. The reason is that an own bucket stops a nonprod key from reaching a prod copy. The owner chose 3 days on 2026-12-24. The owner gave no reason for the number. Once it is on main, the bucket will keep the newest 3 daily copies, with a 2-day lock and a 3-day expiry. Prod stays on `kore-backups`, with 14 daily copies, a 13-day lock and a 14-day expiry.

The cost is this. After 3 days without a backup, no copy of a kore-nonprod database stays. The alarm will be in [An alarm speaks when a database backup is missing, within 1.5 days on kore-nonprod](https://github.com/corekraft/kore/issues/8983).

Record [`Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller`](0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md) keeps the newest 14 daily backups. That count is per database and per snapshot. For nonprod, this record keeps the newest 3, in a bucket of its own. Nonprod Flagger backups will go into `kore-backups-nonprod` at the usual path, once that bucket is on main.

Each key covers only its own bucket. The key of kore-prod will cover `kore-backups`. The key of kore-nonprod will cover `kore-backups-nonprod` once a required later change is on main. Once that bucket is on main, a nonprod key can delete or overwrite a nonprod object after 2 days.

The decision names four buckets. A required later change adds `kore-backups-nonprod`, with a 2-day lock and a 3-day expiry. Until that change is on main, the OpenTofu code does not declare it, and the nonprod environment file names `kore-backups`.
