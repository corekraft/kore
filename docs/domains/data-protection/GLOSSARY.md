---
status: active
summary: The terms Data protection and recovery uses in its own sense, from the export, its manifest and retained data to the backup target, the restorable backup, drill evidence, the canary database and the recovery identities; shared terms link to the context map.
last-verified: 2026-11-29
---

# Data protection and recovery glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms). From it this
domain uses the flag terms (feature flag, flag manifest, proof run), the
delivery loop's safety pattern and outcome, and the app model's service and
app record. Three of its terms are listed under the context map's
[Terms with two meanings](../terms-with-two-meanings.md): **Freshness
record**, **Drill-only identity** and **Manifest**.

**Restorable backup** is defined here, and every other domain reads it from
here. Database change safety's contract release gate is one of them
([its glossary](../database-change/GLOSSARY.md)). **Protection class**,
**Recovery kit** and **Recovery hold** are defined here too, and the root
glossary's index points to them.

**Retained data**:
Data whose claim has `retentionPolicy: Retain`, so it outlives the claim:
retained claims, their labelled volume claims, and every PersistentVolume of
the `kore-retained` class, a `Released` one included. Retention keeps data;
it is not a backup ([Separate claims from workloads and retain data by default](../../decisions/0003-separate-claims-and-retain-data.md), [Discover retained volumes by storage class](decisions/0061-retained-volumes-are-discovered-by-storage-class.md)).
_Avoid_: Persistent data, kept data

**Export**:
An age-encrypted `pg_dump` of one retained database, written by
`kore data export` to `.kore/exports/<environment>/` on the controller with its
**Manifest** beside it. It is the local backup ([Local export and restore of retained data](decisions/0029-local-export-and-restore.md), [Report backup freshness against the recovery point objective](decisions/0074-backup-freshness-row.md)). On vps it
is an extra manual copy that counts for no gate.
_Avoid_: Dump file, local backup file

**Manifest**:
The JSON record beside an **Export** or a **Backup**: environment, time,
recipients, contents, and the artifact's file name, SHA-256 and size. A backup's
manifest also names the target kind, the dump tool version and the PostgreSQL
major. Only an artifact that still matches its manifest counts as a verified
export or backup; a bare checksum file never does.
_Avoid_: Checksum file, sidecar

**Recovery objective**:
One entry of `infra/catalog/recovery.yaml`: a kind of data in one environment,
its protection (`data-export`, `rebuild` or `scheduled-backup`), its schedule,
its recovery point (RPO) and recovery time (RTO) in minutes, and its restore
test. Every stateful component has one ([Declare recovery objectives and check upgrades offline](decisions/0070-recovery-objectives-and-offline-ops-checks.md)).
_Avoid_: SLA, backup policy

**Backup**:
On vps, one scheduled or on-demand encrypted dump of a backed-up database or
an OpenBao snapshot, written write-only to the **Backup target** under
`<environment>/<namespace>/<cluster>/<database>/<UTC timestamp>.sql.age`,
or under the path of its service,
`<organization>/<suborganization>/svc/<service>/environment=<environment>/database=<database>/date=<YYYY-MM-DD>/<UTC timestamp>.sql.age`,
with its **Manifest** ([Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md), accepted). Locally, the **Export** stands in
for it.
_Avoid_: Snapshot (for a database), archive

**Backed-up database**:
A database entry whose `backup` field is `true`, or a database the platform
owns, which is always backed up. A `Retain` database with backup off is
reported unprotected; backup on a `Delete` claim is refused.
_Avoid_: Protected database, opted-in database

**Backup target**:
The S3-compatible store that backups are written to, declared once for an
environment with a kind, `interim` or `off-host`. The box holds only a
credential that creates objects; reading and deleting stay on the controller.
_Avoid_: Backup bucket, backup destination

**Database target**:
An entry of the overlay that sends one **Backed-up database** to a bucket of its
own, with its own credential and service path. It shares the endpoint and the
kind of the **Backup target** ([The off-host backup target is a Cloudflare R2 bucket locked for 13 days and expired at 14](decisions/0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md)).
Validation refuses each entry while `database-backups` is on, because [A database with its own backup target has no allowed key source](https://github.com/corekraft/kore/issues/8927).
_Avoid_: Second backup target, override bucket

**Interim target**:
A **Backup target** that does not survive the loss of the box: today a pinned
SeaweedFS in its own Incus container on the host. Backups written to it prove
the mechanics, not the protection, and every report says "mechanics proven,
not off-host".
_Avoid_: Local target, test target

**Off-host target**:
A **Backup target** outside the box's failure domain, with object lock. A
service with data does not go public until the environment has one. The
provider is the owner's purchase (#2115).
_Avoid_: Remote target, cloud target

**Freshness record**:
The one record of each backup's last success (database, time, digest, size,
target kind), written by the job into a ConfigMap. The `backups` row, the
**Restorable backup** rule and the external Gateway check read it with
`kubectl` and never decrypt. Locally, the newest verified **Export** stands in
for it.
_Avoid_: Backup status, last backup

**Restorable backup**:
A database's newest **Backup** when all three hold: its **Manifest**'s digest
and size agree with the digest and size the job recorded in the **Freshness
record** for the object it uploaded (job-attested, never read back from the
target), it is under 24 hours
old, and the mechanism has a passing **Restore drill** in the **Drill evidence**
younger than 30 days. It is one rule, read from the **Freshness record** and the
**Drill evidence** without decrypting and without any target read. A contract
release (Database change safety's gate, #1579), a vps destroy and a rollout that
changes a database or OpenBao each need one. The owner approved it on #2611
(2026-11-30), and [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md) accepts it on 2026-12-02.
_Avoid_: Fresh backup, valid backup, verified backup

**Restore drill**:
A restore of a real **Backup** from the target into a scratch database next to
the live one, run from the controller. It checks row counts against the
**Manifest** and measures the time. Its result is recorded as a live-run
outcome and in the **Drill evidence** (#1671).
_Avoid_: Backup test, recovery test

**Drill evidence**:
The append-only record of each restore drill and weekly canary restore: its
source, time, database and result. It is written only by its owning command
and read by the **Restorable backup** rule (#2535), which needs a passing
drill younger than 30 days and never reads the target object.
_Avoid_: Drill log, test results

**Canary database**:
A platform-owned synthetic database with fixed rows, backed up like any
other. Every week its restore is checked without a person, using the
**Drill-only identity**. It holds no real data.
_Avoid_: Test database, drill database

**Drill-only identity**:
The age identity, kept on kore-agents, that decrypts only the **Canary
database**'s backups. No real-data recipient list names it. It is a recorded
exception to "only public recipients on the box" (#1670).
_Avoid_: Test key, canary key

**Recovery recipient**:
The second age recipient on every real-data **Backup**. Its identity is kept
by the owner, off the box and off the controller, so losing the controller does
not make every backup unreadable. The recovery kit lists where it is held,
never its value.
_Avoid_: Backup key, escrow key

**Scratch clone**:
A copy of a live database, dumped from the primary straight into a scratch
database and never stored, so nothing in the cluster decrypts a **Backup**.
Database change safety's shadow run uses it (#1657), as [App migrations run before the rollout, expand first and contract after the soak](../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md)'s refinement
of 2026-12-02 (#2505) decides; it does not restore the latest backup.
_Avoid_: Shadow restore, backup restore

**Final backup**:
The on-demand **Backup** taken before any removal of data on vps, such as
`--purge-data`. Its location is printed, and it is never deleted; it ages out
by retention.
_Avoid_: Last backup, pre-delete snapshot

## Protection and recovery

**Protection class**:
How a thing on the box comes back after the box is lost: rebuilt from git, rebuilt from elsewhere, regenerated, or backed up. Each thing on the box has exactly one.
_Avoid_: Backup tier, recovery tier

**Recovery kit**:
The keys and credentials the owner holds off the box and off the controller so that every backup stays readable and the box can be rebuilt. The repository lists where each is held, never a value.
_Avoid_: Key backup, escrow

**Recovery hold**:
The state of a rebuilt environment in which no application is synced until its databases are restored. It is lifted by the restore, never by the application.
_Avoid_: Maintenance mode, freeze
