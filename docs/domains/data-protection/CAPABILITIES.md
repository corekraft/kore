---
status: active
summary: The capabilities Data protection and recovery offers, each with its status written by harness capability status from its evidence; the local encrypted export and restore, retained-data discovery, recovery objectives and the backup freshness row are decided, and so are the vps backup capabilities that accepted "Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller" decides (#2568, 2026-12-02); three vps capabilities without recorded products and one with two flags wait under Not yet a capability.
last-verified: 2026-12-02
capabilities:
  [
    {
      id: encrypted-data-export,
      title: Retained databases exported age-encrypted to the controller with a digest manifest,
      status: decided,
      flag: none,
      flag-reason: "Older than flags: “Local export and restore of retained data” (2026-11-08) decided it before “Live proof gates activation, not merge” (2026-11-11) put cluster-facing changes behind flags; it is a controller command an operator runs by name, and it reads the cluster without changing it",
      products: [data-protection, local-environment],
      items: [],
      decided-by: [29],
      environments: {},
    },
    {
      id: fresh-profile-restore,
      title: "An export restored into a fresh profile, refusing a non-empty database without a second opt-in",
      status: decided,
      flag: none,
      flag-reason: "Older than flags: “Local export and restore of retained data” (2026-11-08) decided it before “Live proof gates activation, not merge” (2026-11-11); it runs only when an operator names it, and its overwrite stays behind --overwrite-data --yes",
      products: [data-protection, local-environment],
      items: [],
      decided-by: [29],
      environments: {},
    },
    {
      id: retained-data-discovery,
      title: "Retained data found by claim, labelled volume claim and kore-retained volume, failing closed",
      status: decided,
      flag: none,
      flag-reason: "Older than flags: “Discover retained volumes by storage class” (2026-11-08) decided it before “Live proof gates activation, not merge” (2026-11-11); it is a read that only adds refusals to destroy and app down",
      products: [data-protection, local-environment, suborgs],
      items: [],
      decided-by: [61],
      environments: {},
    },
    {
      id: recovery-objectives,
      title: "Every stateful component declares a recovery objective, checked offline",
      status: decided,
      flag: none,
      flag-reason: "Older than flags: “Declare recovery objectives and check upgrades offline” (2026-11-08) decided it before “Live proof gates activation, not merge” (2026-11-11); it is catalog data checked by read-only commands, and nothing reaches a cluster",
      products: [data-protection, rebuild-the-box],
      items: [],
      decided-by: [70],
      environments: {},
    },
    {
      id: backup-freshness-row,
      title: An audit-only backups row in platform status that names an export older than the recovery point,
      status: decided,
      flag: none,
      flag-reason: "Older than flags: “Report backup freshness against the recovery point objective” (2026-11-09) decided it before “Live proof gates activation, not merge” (2026-11-11); it is a read-only status row that gates nothing",
      products: [data-protection, local-environment],
      items: [],
      decided-by: [74],
      environments: {},
    },
    {
      id: scheduled-database-backup,
      title: "Each backed-up database dumped daily through age to the target, one job at a time, by a read-only backup role",
      status: decided,
      flag: database-backups,
      products: [data-protection, data-services, ship-an-app, rebuild-the-box],
      items: [1638, 1639, 1644, 2533, 2534],
      decided-by: [155],
      environments: {},
    },
    {
      id: backup-target,
      title: "A typed backup target with a kind, interim or off-host, a write-only box credential, retention of the newest 14 and a controller prune",
      status: decided,
      flag: database-backups,
      products: [data-protection, host-node],
      items: [1635, 1643, 1668, 2609],
      decided-by: [155],
      environments: {},
    },
    {
      id: database-backup-opt-in,
      title: "A backup field on each database entry, refused on a Delete claim and without a target; platform databases are always backed up",
      status: decided,
      flag: database-backups,
      products: [data-protection, golden-path, ship-an-app],
      items: [1641],
      decided-by: [155],
      environments: {},
    },
    {
      id: backup-gate-facts,
      title: "The target kind and whether each service has data, published for the external Gateway check",
      status: decided,
      flag: database-backups,
      products: [data-protection, name-serving, names-on-vps],
      items: [1656],
      decided-by: [155],
      environments: {},
    },
    {
      id: restorable-backup,
      title: "A database's newest backup is restorable when its freshness record and drill evidence agree: digest and size as the job recorded, under 24 hours old, and a passing restore drill within 30 days",
      status: decided,
      flag: database-backups,
      products: [data-protection, database-change, ship-an-app],
      items: [1652, 2220, 2534, 2535, 1671],
      decided-by: [155],
      environments: {},
    },
    {
      id: target-restore,
      title: "kore data restore pulls a backup from the target, decrypts it on the controller and loads it, refusing a non-empty database without a second opt-in",
      status: decided,
      flag: database-backups,
      products: [data-protection, rebuild-the-box],
      items: [1650, 1671],
      decided-by: [155],
      environments: {},
    },
    {
      id: destroy-needs-restorable,
      title: "kore platform destroy is refused without a restorable backup, and takes a final backup before any data removal",
      status: decided,
      flag: database-backups,
      products: [data-protection, suborgs],
      items: [1654],
      decided-by: [155],
      environments: {},
    },
    {
      id: rollout-needs-restorable,
      title: "A rollout that changes CloudNativePG, the PostgreSQL composition, OpenBao or k3s is refused unless each database and the OpenBao snapshot is restorable",
      status: decided,
      flag: database-backups,
      products: [data-protection, platform-releases],
      items: [1655],
      decided-by: [155],
      environments: {},
    },
    {
      id: scratch-clone,
      title: "A database cloned from the live primary into a scratch database, never stored, which Database change safety's shadow run uses",
      status: decided,
      flag: database-backups,
      products: [data-protection, database-change],
      items: [1657, 2505],
      decided-by: [155, 171],
      environments: {},
    },
    {
      id: openbao-snapshot,
      title: "A daily encrypted Raft snapshot of OpenBao, written to the same target under the same retention",
      status: decided,
      flag: openbao-snapshots,
      products: [data-protection, secrets, rebuild-the-box],
      items: [1659],
      decided-by: [155, 167],
      environments: {},
    },
    {
      id: openbao-snapshot-restore,
      title: "An OpenBao snapshot restored into a fresh instance from the controller",
      status: decided,
      flag: openbao-snapshots,
      products: [data-protection, secrets, rebuild-the-box],
      items: [1660],
      decided-by: [155, 167],
      environments: {},
    },
    {
      id: ledger-copy,
      title: "The stage ledger copied daily, encrypted, to the target",
      status: decided,
      flag: ledger-offsite-copy,
      products: [data-protection, factory],
      items: [1664],
      decided-by: [155],
      environments: {},
    },
    {
      id: backup-alerts,
      title: "Notify-only alerts for a failed or missed backup and an unreadable target, on Signals and alerts' one path",
      status: decided,
      flag: database-backups,
      products: [data-protection, signals-alerts],
      items: [1665],
      decided-by: [155],
      environments: {},
    },
  ]
---

# Data protection and recovery capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

The five local capabilities are decided by accepted ADRs and work in local.
The vps backup capabilities are decided by
[Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md),
accepted on #2568 on 2026-12-02 with its "What restorable means" bullet as
answered on #2611. Three of them, and `backup-before-migration`, are listed
under [Not yet a capability](#not-yet-a-capability).

## encrypted-data-export

`kore data export --environment <env>` runs `pg_dump` in the primary of each
retained CloudNativePG cluster and pipes the dump through `age` to every
recipient that `.sops.yaml` names for the environment. Only ciphertext is
written, mode 0600, under the gitignored `.kore/exports/<environment>/`, beside
a manifest that records the environment, time, recipients, contents, digest
and size. Only a manifest whose artifact still matches proves an export, so a
bare checksum file never counts, and `cluster destroy` accepts an unreachable
profile only when such an export exists. The export refuses a placeholder or
malformed recipient before it contacts the cluster. It also refuses while a
retained volume exists that the dump does not cover.

- **Decided by**
  [Local export and restore of retained data](decisions/0029-local-export-and-restore.md#decision)
  (accepted), with its note of 2026-11-20 on one recipient per machine.
- **Flag:** none. It is older than flags, and it is a controller command an
  operator runs by name.
- **Products:** Data protection and recovery itself; Local environment, whose
  `cluster destroy` trusts the verified export and whose recovery objective
  names an export before `kore local down --prune`.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## fresh-profile-restore

`kore data restore --from <artifact>` checks the artifact's digest against its
manifest, finds the manifest's cluster by its retention label and loads the
dump with `psql --single-transaction` through `kubectl exec`. It decrypts with
`age --decrypt --identity`, taking `--identity` or `SOPS_AGE_KEY_FILE`, so age
reads the key and kore never does. A database that already holds tables is
refused unless `--overwrite-data --yes` is given, which drops and recreates
schema `public` in the same transaction as the load.

- **Decided by**
  [Local export and restore of retained data](decisions/0029-local-export-and-restore.md#decision)
  (accepted).
- **Flag:** none. It is older than flags, and its overwrite stays behind the
  data-destruction second opt-in.
- **Products:** Data protection and recovery itself; Local environment, whose
  fresh profile it fills.
- **Items:** none open. Its live restore spec,
  `tools/kore/src/ops/data-restore.live.spec.ts`, runs only when asked.
- **Environments:** none activated; it has no flag.

## retained-data-discovery

`retainedResources` lists every retained thing in an environment or a
namespace. That covers labelled `PostgreSQLInstance` claims, labelled
PersistentVolumeClaims and every PersistentVolume of the `kore-retained`
storage class, including a `Released` volume whose claim is gone. A list that
cannot be read or parsed refuses and never counts as no data. `cluster
destroy` is refused, and `app down` reports the data, while anything retained
survives.

- **Decided by**
  [Discover retained volumes by storage class](decisions/0061-retained-volumes-are-discovered-by-storage-class.md#decision)
  (accepted), which refines Data services' [Scope PostgreSQL API permissions, status, and retained-data discovery](../data-services/decisions/0020-postgresql-api-scoped-rbac-status-and-retention.md) and the platform's [Separate claims from workloads and retain data by default](../../decisions/0003-separate-claims-and-retain-data.md).
- **Flag:** none. It is older than flags, and it only adds refusals.
- **Products:** Data protection and recovery itself; Local environment, whose
  destroy it guards; Suborg tenancy, whose services keep their data when they
  are taken down.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## recovery-objectives

`infra/catalog/recovery.yaml` (schema `infra/catalog/schemas/recovery.schema.json`)
lists, for each kind of data and each environment, its components, its
protection (`data-export`, `rebuild` or `scheduled-backup`), its schedule, its
recovery point and time objectives and its restore test. Validation refuses a
component that declares a volume or a retention label but has no objective,
and a local export objective whose restore test is not a `*.live.spec.ts`.
`kore ops recovery` checks the file, read-only. A `scheduled-backup`
objective stays `planned` until a live restore proves it.

- **Decided by**
  [Declare recovery objectives and check upgrades offline](decisions/0070-recovery-objectives-and-offline-ops-checks.md#decision)
  (accepted), refined by [Unit tests mock everything outside the unit and integration tests gate only a release](../../decisions/0098-unit-tests-mock-everything-outside-the-unit-and-integration-tests-gate-only-a-release.md) on the live spec suffix.
- **Flag:** none. It is catalog data and a read-only check.
- **Products:** Data protection and recovery itself; Rebuild the box, whose
  per-class vps objectives (#1667, closed) live in the same file.
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## backup-freshness-row

`kore platform status` shows a `backups` row whenever the environment has a
`data-export` objective. With no retained data the row is `ready`. With
retained data it is `ready` while the newest export that still matches its
manifest is within the recovery point, and `degraded` when the export is older
or missing; then it names the age, the recovery point and the
`kore data export` command to run. An unreadable cluster is `missing`. The row
reads manifest metadata and `kubectl get` only, never decrypts, and neither
the status exit code nor the admission gate reads it.

- **Decided by**
  [Report backup freshness against the recovery point objective](decisions/0074-backup-freshness-row.md#decision)
  (accepted).
- **Flag:** none. It is a read-only, audit-only row.
- **Products:** Data protection and recovery itself; Local environment, where
  it reports today. On vps it reads the freshness record instead (#1647,
  below).
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## scheduled-database-backup

Each backed-up database is dumped daily through `age` to the target, one job at
a time, by a read-only `backup` role that reads the replica when there is one.
Its password is generated and copied into one backup-job namespace per
environment, and that namespace alone holds the write-only target credential
(#2533, option A).

- **Decided by**
  [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md#decision)
  (accepted on #2568, 2026-12-02).
- **Flag:** `database-backups`, off in every overlay and not applicable to
  local and managed-example.
- **Products:** Data protection and recovery itself; Data services; Ship an
  app; Rebuild the box.
- **Items:** #1638 and #1639 (built), #1644, #2533 (answered, option A), #2534.
- **Environments:** none activated.

## backup-target

A typed target with a kind, `interim` or `off-host`, a write-only credential for
the box, retention of the newest 14 and a controller prune. The interim target
is the pinned SeaweedFS and is labelled "mechanics proven, not off-host" in
status and drill records.

- **Decided by**
  [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md#decision)
  (accepted on #2568, 2026-12-02).
- **Flag:** `database-backups`.
- **Products:** Data protection and recovery itself; Host and node.
- **Items:** #1635 and #1643 (built), #1668 (the interim SeaweedFS, Host and
  node's), #2609 (the off-host bucket, the owner's purchase; #2115 closed as its
  duplicate).
- **Environments:** none activated.

## database-backup-opt-in

`backup` on each database entry, refused on a `Delete` claim and without a
target. Platform databases are always backed up, and the rest are reported
unprotected.

- **Decided by**
  [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md#decision)
  (accepted on #2568, 2026-12-02).
- **Flag:** `database-backups`.
- **Products:** Data protection and recovery itself; Golden-path app kit; Ship
  an app.
- **Items:** #1641 (built).
- **Environments:** none activated.

## backup-gate-facts

The target kind and whether each service has data, published for the external
Gateway check.

- **Decided by**
  [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md#decision)
  (accepted on #2568, 2026-12-02).
- **Flag:** `database-backups`.
- **Products:** Data protection and recovery itself; Name serving; Names on vps.
- **Items:** #1656 (built).
- **Environments:** none activated.

## restorable-backup

A database's newest backup is restorable when its freshness record and the
drill evidence agree: the digest and size the job recorded when it uploaded the
object, under 24 hours old, and a passing restore drill within the last 30 days.
The rule reads no target object and no credential, as the owner answered on
#2611 (option A) and #2610 (option 2). It is the rule every gate that needs a
backup asks, defined in the [glossary](GLOSSARY.md).

- **Decided by**
  [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md#decision)
  (accepted on #2568, 2026-12-02, with the bullet as amended), and #1652, the
  closed decision on the rule.
- **Flag:** `database-backups`.
- **Products:** Data protection and recovery itself; Database change safety;
  Ship an app.
- **Items:** #1652 (closed), #2220 (its brief), #2534, #2535, #1671.
- **Environments:** none activated.

## target-restore

`kore data restore --environment vps --from <object>` pulls the object from the
target, decrypts it on the controller and loads it, refusing a non-empty
database without `--overwrite-data --yes`.

- **Decided by**
  [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md#decision)
  (accepted on #2568, 2026-12-02).
- **Flag:** `database-backups`.
- **Products:** Data protection and recovery itself; Rebuild the box.
- **Items:** #1650 and #1671 (the live drill).
- **Environments:** none activated.

## destroy-needs-restorable

`kore platform destroy --environment vps` is refused while a retained database
has no restorable backup, and a final backup is taken before any data removal.

- **Decided by**
  [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md#decision)
  (accepted on #2568, 2026-12-02).
- **Flag:** `database-backups`.
- **Products:** Data protection and recovery itself; Suborgs.
- **Items:** #1654.
- **Environments:** none activated.

## rollout-needs-restorable

A rollout that changes CloudNativePG, the PostgreSQL composition, OpenBao or
k3s is refused unless each backed-up database and the OpenBao snapshot have a
restorable backup. #2304 splits the integration ticket.

- **Decided by**
  [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md#decision)
  (accepted on #2568, 2026-12-02).
- **Flag:** `database-backups`.
- **Products:** Data protection and recovery itself; Platform releases.
- **Items:** #1655.
- **Environments:** none activated.

## scratch-clone

A database cloned from the live primary into a scratch database, never stored.
Database change safety's shadow run uses it, as [App migrations run before the rollout, expand first and contract after the soak](../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md) says after #2505.

- **Decided by**
  [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md#decision)
  (accepted on #2568) and
  [App migrations run before the rollout, expand first and contract after the soak](../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md#status)
  (accepted on #2505), both on 2026-12-02.
- **Flag:** `database-backups`.
- **Products:** Data protection and recovery itself; Database change safety.
- **Items:** #1657, #2505.
- **Environments:** none activated.

## openbao-snapshot

A daily encrypted Raft snapshot of OpenBao, encrypted to the same recipients and
written to the same target under the same retention and write-only credential.

- **Decided by**
  [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md#decision)
  (accepted on #2568, 2026-12-02) and
  [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](../secrets/decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md#decision)
  (accepted on #2588, 2026-11-30).
- **Flag:** `openbao-snapshots`, which requires the OpenBao provider flag and
  `database-backups`.
- **Products:** Data protection and recovery itself; Secrets; Rebuild the box.
- **Items:** #1659 (blocked by #2569, a request to Secrets).
- **Environments:** none activated.

## openbao-snapshot-restore

An OpenBao snapshot restored into a fresh instance from the controller.

- **Decided by**
  [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md#decision)
  (accepted on #2568, 2026-12-02) and
  [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](../secrets/decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md#decision)
  (accepted on #2588, 2026-11-30).
- **Flag:** `openbao-snapshots`.
- **Products:** Data protection and recovery itself; Secrets; Rebuild the box.
- **Items:** #1660.
- **Environments:** none activated.

## ledger-copy

The stage ledger copied daily, encrypted, to the target. #2304 splits the
ticket.

- **Decided by**
  [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md#decision)
  (accepted on #2568, 2026-12-02).
- **Flag:** `ledger-offsite-copy`.
- **Products:** Data protection and recovery itself; Factory.
- **Items:** #1664.
- **Environments:** none activated.

## backup-alerts

Notify-only alerts for a failed or missed backup and an unreadable target, on
Signals and alerts' one path. They never gate admission.

- **Decided by**
  [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md#decision)
  (accepted on #2568, 2026-12-02).
- **Flag:** `database-backups`.
- **Products:** Data protection and recovery itself; Signals and alerts.
- **Items:** #1665.
- **Environments:** none activated.

## Not yet a capability

These three capabilities and one more wait. Each is listed with the record it
takes once it is decided, and the status command counts only `shape:impl` items
toward `built`.

- **`backup-before-migration`**: a backup as the first hook of a release
  that carries a migration. [App migrations run before the rollout, expand first and contract after the soak](../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md) and [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md) decide it, but its work needs
  two flags, `database-backups` and `app-delivery`, and a capability entry names
  one flag. Products: data-protection, database-change, golden-path,
  ship-an-app. Items: #1658 (split by #2304). The owner or the planner names the
  flag on #1658 before it enters the list.
- **`on-demand-backup`**: `kore data backup --environment vps` runs the job and
  waits for its manifest. Flag `database-backups`. Items: #1649. Its products
  are not recorded in this file yet.
- **`vps-backup-freshness`**: each backup's last success recorded in one
  ConfigMap, read by the `backups` row on vps. Flag `database-backups`. Items:
  #1647. Its products are not recorded in this file yet.
- **`weekly-restore-drill`**: the canary database restored every week without a
  person, with the drill-only identity. Flag `database-backups`. Items: #1663.
  Its products are not recorded in this file yet.
