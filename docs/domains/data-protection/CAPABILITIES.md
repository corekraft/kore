---
status: active
summary: The capabilities Data protection and recovery offers, each with its status written by harness capability status from its evidence; the local encrypted export and restore, retained-data discovery, recovery objectives and the backup freshness row are decided, and the vps backup capabilities wait on #2568's decision on ADR 0155.
last-verified: 2026-11-29
capabilities:
  [
    {
      id: encrypted-data-export,
      title: Retained databases exported age-encrypted to the controller with a digest manifest,
      status: decided,
      flag: none,
      flag-reason: "Older than flags: ADR 0029 (2026-11-08) decided it before ADR 0077 (2026-11-11) put cluster-facing changes behind flags; it is a controller command an operator runs by name, and it reads the cluster without changing it",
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
      flag-reason: "Older than flags: ADR 0029 (2026-11-08) decided it before ADR 0077 (2026-11-11); it runs only when an operator names it, and its overwrite stays behind --overwrite-data --yes",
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
      flag-reason: "Older than flags: ADR 0061 (2026-11-08) decided it before ADR 0077 (2026-11-11); it is a read that only adds refusals to destroy and app down",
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
      flag-reason: "Older than flags: ADR 0070 (2026-11-08) decided it before ADR 0077 (2026-11-11); it is catalog data checked by read-only commands, and nothing reaches a cluster",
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
      flag-reason: "Older than flags: ADR 0074 (2026-11-09) decided it before ADR 0077 (2026-11-11); it is a read-only status row that gates nothing",
      products: [data-protection, local-environment],
      items: [],
      decided-by: [74],
      environments: {},
    },
  ]
---

# Data protection and recovery capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([ADR 0193](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

The five below are decided by accepted ADRs and work in local. The vps
backup capabilities rest on ADR 0155, which is `proposed`, so they are listed
under [Not yet a capability](#not-yet-a-capability) until #2568 decides it.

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
  [ADR 0029](../../decisions/0029-local-export-and-restore.md#decision)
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
  [ADR 0029](../../decisions/0029-local-export-and-restore.md#decision)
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
  [ADR 0061](../../decisions/0061-retained-volumes-are-discovered-by-storage-class.md#decision)
  (accepted), which refines Data services' ADR 0020 and the platform's ADR 0003.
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
  [ADR 0070](../../decisions/0070-recovery-objectives-and-offline-ops-checks.md#decision)
  (accepted), refined by ADR 0098 on the live spec suffix.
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
  [ADR 0074](../../decisions/0074-backup-freshness-row.md#decision)
  (accepted).
- **Flag:** none. It is a read-only, audit-only row.
- **Products:** Data protection and recovery itself; Local environment, where
  it reports today. On vps it reads the freshness record instead (#1647,
  below).
- **Items:** none open.
- **Environments:** none activated; it has no flag.

## Not yet a capability

These capabilities rest on
[ADR 0155](../../decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md),
which is `proposed`. A capability enters the list above only once an accepted
ADR or a closed `shape:decision` item decides it. #2568 asks for that
decision; once it closes, each entry below is added with `decided-by: [155]`,
and the status command writes its rung. The built work (#1635, #1638, #1639,
#1641, #1643, #1656) has no `shape:impl` label, and the status command counts
only `shape:impl` items toward `built`.

The vps flags are `database-backups` and `openbao-snapshots`. Both are off in
every overlay and not applicable to local and managed-example. #2536 turns
them on after the two live drills, #1671 and #1672.

- **`scheduled-database-backup`**: each backed-up database is dumped daily
  through `age` to the target, one job at a time, by a read-only `backup`
  role that reads the replica when there is one. Flag `database-backups`.
  Products: data-protection, data-services, ship-an-app, rebuild-the-box.
  Items: #1638 and #1639 (built), #1644, #2533 (the credentials, the owner's),
  #2534.
- **`backup-target`**: a typed target with a kind (`interim` or
  `off-host`), a write-only credential for the box, retention of the newest 14
  and a controller prune. Flag `database-backups`. Products: data-protection,
  host-node. Items: #1635 and #1643 (built), #1668 (the interim SeaweedFS,
  Host and node's), #2115 (the off-host bucket, the owner's purchase).
- **`database-backup-opt-in`**: `backup` on each database entry, refused on a
  `Delete` claim and without a target; platform databases are always backed
  up, and the rest are reported unprotected. Flag `database-backups`.
  Products: data-protection, golden-path, ship-an-app. Items: #1641 (built).
- **`backup-gate-facts`**: the target kind and whether each service has
  data, published for the external Gateway check. Flag `database-backups`.
  Products: data-protection, name-serving, names-on-vps. Items: #1656 (built).
- **`restorable-backup`**: the one rule every gate asks, defined in the
  [glossary](GLOSSARY.md). Flag `database-backups`. Products: data-protection,
  database-change, ship-an-app. Items: #1652 (the decision), #2220 (its brief),
  #2534, #2535, #1671. It is decided once #1652 closes, without waiting for
  #2568.
- **`vps-backup-freshness`**: each backup's last success recorded in one
  ConfigMap, read by the `backups` row on vps. Flag `database-backups`. Items:
  #1647.
- **`on-demand-backup`**: `kore data backup --environment vps` runs the job
  and waits for its manifest. Flag `database-backups`. Items: #1649.
- **`target-restore`**: `kore data restore --environment vps --from <object>`
  pulls, decrypts on the controller and loads. Flag `database-backups`.
  Products: data-protection, rebuild-the-box. Items: #1650, #1671.
- **`destroy-needs-restorable`**: `kore platform destroy` refused without a
  restorable backup, and a final backup taken before any data removal. Flag
  `database-backups`. Products: data-protection, suborgs. Items: #1654.
- **`rollout-needs-restorable`**: a rollout that changes CloudNativePG, the
  PostgreSQL composition, OpenBao or k3s refused unless each is restorable.
  Flag `database-backups`. Products: data-protection, platform-releases.
  Items: #1655 (an integration ticket that #2304 splits).
- **`backup-before-migration`**: a backup as the first PreSync hook of a
  release that carries a migration. Flags `database-backups` and
  `app-delivery`. Products: data-protection, database-change, golden-path,
  ship-an-app. Items: #1658 (split by #2304).
- **`scratch-clone`**: a database cloned from the live primary into a
  scratch database, never stored. Flag `database-backups`. Products:
  data-protection, database-change. Items: #1657. Whether Database change
  safety's shadow run uses it, or a restore of the latest backup, is open under
  #2505.
- **`openbao-snapshot`** and **`openbao-snapshot-restore`**: a daily
  encrypted Raft snapshot, and its restore into a fresh instance from the
  controller. Flag `openbao-snapshots`. Products: data-protection, secrets,
  rebuild-the-box. Items: #1659 (blocked by #2569, a request to Secrets) and
  #1660.
- **`weekly-restore-drill`**: the canary database restored every week
  without a person, with the drill-only identity. Flag `database-backups`.
  Items: #1663.
- **`ledger-copy`**: the stage ledger copied daily, encrypted, to the
  target. Flag `database-backups`. Products: data-protection, factory. Items:
  #1664 (split by #2304).
- **`backup-alerts`**: notify-only alerts for a failed or missed backup and
  an unreadable target, on Signals and alerts' one path. Flag
  `database-backups`. Products: data-protection, signals-alerts. Items:
  #1665.
