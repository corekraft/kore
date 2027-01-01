# Backups and Recovery Point Objective

How retained data is protected and how Kore tells you when the protection is stale
([Report backup freshness against the recovery point objective](../domains/data-protection/decisions/0074-backup-freshness-row.md),
[Local export and restore of retained data](../domains/data-protection/decisions/0029-local-export-and-restore.md),
[Declare recovery objectives and check upgrades offline](../domains/data-protection/decisions/0070-recovery-objectives-and-offline-ops-checks.md)).

## Target

- **Local:** `kore data export --environment local` writes an age-encrypted
  `pg_dump` of each retained CloudNativePG cluster plus a digest manifest to
  `.kore/exports/local/` on the host. It survives `cluster destroy` and
  `kore local down --prune`, which an in-cluster backup would not.
- **Managed:** provider object storage. **Not yet implemented**; the managed
  objective in `infra/catalog/recovery.yaml` is `planned` until a live restore
  proves it (Step 7).
- **vps:** a daily, age-encrypted, in-cluster dump to a typed target on the
  box's own disks until an off-host target exists. **Planned**; see
  [vps](#vps) below.

## Objective

There is no scheduler. The schedule is the recovery point objective declared in
[`infra/catalog/recovery.yaml`](../../infra/catalog/recovery.yaml)
(`retained-postgresql`: RPO 1440 minutes, RTO 15 minutes), validated by
`kore ops recovery`. The operator keeps it by exporting before destroy, before an
upgrade, and at least daily while retained data exists.

## Checking it

`kore platform status --environment local` includes a `backups` row:

| State      | Meaning                                                                                                                                                            |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ready`    | No retained data exists, or the newest verified export is younger than the RPO.                                                                                    |
| `degraded` | Retained data exists and the newest export is older than the RPO, or there is none. The detail names the age, the RPO, and `kore data export --environment local`. |
| `missing`  | The cluster could not be read, so retained data could not be listed.                                                                                               |

The row reads export manifest metadata and `kubectl get` only; it never decrypts
and never touches key material. It is audit-only: a degraded `backups` row does
not close the admission gate, does not fail `kore platform up`, and does not
change the `kore platform status` exit code.

## Restore

Restore into a fresh profile with `kore data restore --from <artifact> --environment local`,
as described in [registry recovery](registry.md#restore-and-disaster-recovery)
and [Local export and restore of retained data](../domains/data-protection/decisions/0029-local-export-and-restore.md). The restore time objective is measured by the opt-in spec
`npm run test:live:ops`, not assumed.

## vps

**Planned.** The vps environment will back up its retained data on a schedule
([Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../domains/data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md),
with the rebuild in [The box is rebuilt from git, GHCR and backups under a recovery hold](../decisions/0156-the-box-is-rebuilt-from-git-ghcr-and-backups-under-a-recovery-hold.md)).
The backup job is not built yet. The controller's credential apply and prune are
built dark behind `database-backups`, and both backup flags are off in every
overlay, so nothing here runs until a live proof turns a flag on.
The owner steps for the interim SeaweedFS credentials and the drill identities are
in [SeaweedFS credentials and the drill identities](seaweedfs-credentials.md).

- **What is backed up.** Each PostgreSQL database that opts in with `backup: true`
  on its entry in the app record, which requires `retentionPolicy: Retain`.
  Platform-owned databases are always backed up. The OpenBao Raft snapshot is
  backed up on its own daily job, and the stage ledger is copied daily, encrypted.
  Nothing else is: telemetry is lost on purpose, images come from GHCR, and
  cluster-generated keys are regenerated.
- **Schedule and objective.** One daily job, outside any Sunday maintenance window.
  The recovery point is 24 hours. The newest 14 daily backups per database and per
  snapshot are kept, then aged out by retention. The nonprod overlay keeps the
  newest 3 daily backups, in its own bucket.
- **Target.** A typed `backup.target` in the vps overlay, of kind `interim` or
  `off-host`. The interim target is a pinned SeaweedFS on the box's own disks, so
  it does not survive the loss of the box. Every report names it "mechanics proven,
  not off-host". The off-host target is an S3-compatible bucket outside the box's
  failure domain: the Cloudflare R2 buckets `kore-backups` for the vps, prod and
  Flagger database backups, `kore-backups-nonprod` for the nonprod database
  backups, and `kore-stage-ledger` for the stage-ledger copy.
  `kore-flagger-backups` stays unused, since no database can use it as its own
  bucket and validation refuses an own backup target. The Flagger database's
  backups go into `kore-backups` under the shared key form
  `<environment>/<namespace>/<cluster>/<database>/<UTC timestamp>.sql.age`. The
  buckets are made by `infra/tofu/stacks/backup-bucket`. Each bucket locks its
  objects for 13 days and expires them at 14, except `kore-backups-nonprod`,
  which locks for 2 days and expires at 3. The nonprod overlay names
  `kore-backups-nonprod` and keeps 3 daily copies
  ([The off-host backup target is a Cloudflare R2 bucket locked for 13 days and expired at 14](../domains/data-protection/decisions/0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md)).
  `kore validate` checks the declaration: its fields, an off-host endpoint that
  names the box or its cluster, a backup flag on without a target, and a target
  with no usable age recipient in `.sops.yaml`. The vps overlay declares the
  interim target with a placeholder endpoint. When a backup flag is on,
  `kore validate` checks the run-time value `KORE_BACKUP_ENDPOINT` instead.
  The job's inputs still read the placeholder until that substitution lands,
  so no backup flag turns on before it does. Both backup flags are off in
  every overlay.
- **A bucket for one database (validation).** An entry in
  `backup.databaseTargets` would send one database to its own bucket, with its
  own credential Secret and service path. While `database-backups` is on,
  `kore validate` refuses each entry, naming
  [A database with its own backup target has no allowed key source](https://github.com/corekraft/kore/issues/8927):
  no database may have its own backup target, so remove the entry. An own target
  has no allowed source for its keys. With the flag off, validation accepts an
  entry and no backup job runs. No overlay may declare an entry.
- **Own-target write (refused).** `kore backup write-credential --environment
<env> --database <claim name>` refuses for every database, after the
  `database-backups` check, so nothing is read or applied. The refusal names
  [A database with its own backup target has no allowed key source](https://github.com/corekraft/kore/issues/8927).
  The refusal is final: no database gets its own backup target, bucket, path or
  key. A second S3 write identity for one database, in a Secret on the box, is
  not allowed: it sits outside the secrets store, and no recorded exception names
  it. Nobody makes a `<Secret>-read` file.
  The main target's write command applies only in the `vps` environment, where
  the SeaweedFS write identity is covered by
  [Application secrets never enter git, not even encrypted](../domains/secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md).
  The write command applies only for a vps target of kind `interim`. It refuses
  each other kind and reads nothing. Every other environment refuses it and
  applies nothing.
- **Who holds what.** The box holds only public recipients and a write-only
  credential, so it can write backups and never read or delete them. Restore,
  decryption and deletion run only on the controller, which holds the read and
  prune credentials. Every real-data backup is also encrypted to a second recovery
  recipient, whose identity is in the [recovery kit](recovery-kit.md).
  On the R2 target, which has no write-only key, the box holds an Object Read &
  Write key limited to `kore-backups`, and the 13-day lock of `kore-backups` is
  what refuses a delete or an overwrite ([The off-host backup target is a Cloudflare R2 bucket locked for 13 days and expired at 14](../domains/data-protection/decisions/0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md)).
  In `kore-backups-nonprod`, the write key is limited to that bucket, and its
  2-day lock refuses a delete or an overwrite. A person withdraws the vps key and
  makes no new one, before a person makes the kore-prod key. The order is in [The backup write key is a recorded exception to secrets living only in the store](../domains/data-protection/decisions/0397-the-backup-write-key-is-a-recorded-exception-to-secrets-living-only-in-the-store.md).
- **Retention and prune (built, dark).** The newest 14 daily backups per database
  are kept, or the newest 3 in nonprod. Prune keeps the overlay's count: 14, or 3 in nonprod. Where the target cannot enforce that itself, `kore backup prune
--environment vps` removes the rest as the controller: it lists with the read
  credential. Only a dump set that verifies counts as kept. A snapshot counts by its manifest alone, in each bucket. A complete set that does
  not verify is never deleted. Prune names it. Prune deletes an incomplete dump
  older than the oldest kept set. When a group is short because a set does not
  verify, that group keeps everything. Prune goes on with the other groups by the same rules. The run
  ends with an error. Prune deletes nothing when a bucket with a dump group has
  no key in the environment's list, while a snapshot-only bucket needs no key
  and keeps its manifest-presence rule. The key list is the environment's list
  in `tools/kore/src/cluster/backup-signing-keys.ts`, not a public key of the
  bucket. It asks for consent on a terminal, and only then deletes with the
  delete credential, each backup's manifest and signature first. It refuses in
  a job or a pod,
  and while `database-backups` is off. `kore backup policy --environment vps`
  prints the box's write-only policy: `s3:PutObject` alone, with an explicit deny
  on every delete and retention right. The R2 bucket, `kore-backups`, expires
  every object at 14 days by itself, and `kore-backups-nonprod` at 3 days, so
  neither needs a prune credential, and R2 cannot apply that S3 policy. On an R2
  target, `kore backup policy --environment vps` prints the bucket lock instead:
  the Object Read & Write key limited to the one bucket, the 13-day lock (2 days
  in `kore-backups-nonprod`), the 14-day expiry (3 days there), and the stack
  that makes them,
  `infra/tofu/stacks/backup-bucket`. Its `--json` output names the type of the
  record, `s3` for an S3 policy or `r2-lock` for the R2 lock.
- **Stage ledger copy.** `kore backup ledger-copy --environment vps` reads the
  stage ledger from stdin, encrypts it to the environment's recipients and stores
  it with the write-only credential. It takes the environment lock, and it refuses
  while `ledger-offsite-copy` is off, before it reads stdin or decrypts anything.
  On the R2 target, the copy writes to its own bucket, `kore-stage-ledger`, with
  its own Object Read & Write key, so the database backups and the ledger copy
  never share a key.
- **Findings for the live drill (recorded, not asserted).** No code or document
  here says the interim target supports object lock; the drill records whether
  it does. The drill also records whether the interim target honours
  `If-None-Match: *` on a PUT, which is what refuses an overwrite, since an S3
  policy cannot tell a create from an overwrite of an existing key.
- **Freshness.** The job writes the newest success into a ConfigMap, and the
  `backups` row, the contract check, the destroy check and the rollout check read
  it without decrypting. A backup is restorable when its manifest's digest and size
  agree with the digest and size the job recorded for the object it uploaded, it
  is under 24 hours old, and a restore drill has passed in the append-only drill
  evidence younger than 30 days. The rule reads the freshness record and the
  drill evidence only, never the target object ([Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../domains/data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md)). A stale or interim record never passes a gate.
- **Restore.** Only from the controller, with `kore data restore --environment vps --from <object>`.
  It pulls the object with the controller's read credential and decrypts it locally.
  It refuses a non-empty database without `--overwrite-data --yes`, and it refuses
  a major-version mismatch before it decrypts. `--into <database>` loads into a new
  scratch database created beside the live one, and it is the only path that creates a
  database: a live database that is missing is refused, since CloudNativePG creates it at
  bootstrap. `--into` is create-only: a name that already exists (`postgres` or any other
  database) is refused before anything is pulled or decrypted, with or without
  `--overwrite-data --yes`, so no scratch restore ever replaces a database.
  If the load into a scratch database this run created fails, the restore drops that
  database before it reports the failure, so the same command reruns; if the drop fails,
  the error names the database and the command that drops it.
  It runs only while `database-backups` is on.
  Nobody restores a backup under a service path. `kore data restore --from`
  refuses such a key, naming
  [A database with its own backup target has no allowed key source](https://github.com/corekraft/kore/issues/8927),
  before it reads any identity or credential. To restore from the shared target,
  pass `--from` a key of that target, if one exists, in the form
  `<environment>/<namespace>/<cluster>/<database>/<UTC timestamp>.sql.age`. The
  refusal is final, as for the write command above. The restore of the shared
  target is unchanged.
- **Status.** The `backups` row for vps (**planned**) is audit-only: it warns but
  does not close admission or change the exit status.
- **Manual copy.** `kore data export --environment <name>` stays a manual extra
  copy. It counts for no gate.
- **Whole-box loss.** See [rebuilding the box](rebuild-the-box.md) for the order of
  a rebuild, and [the recovery kit](recovery-kit.md) for what the owner holds.
  The rebuild is not the "recover without a hand" promise.
