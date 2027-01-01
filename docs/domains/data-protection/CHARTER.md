---
status: active
summary: Data protection and recovery keeps retained data recoverable. It exports and restores retained databases encrypted, finds retained data so nothing destroys it unseen, declares a recovery objective for every stateful component, reports a backup older than its objective, and defines when a backup is restorable; the vps backup capabilities are decided by accepted "Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller" (#2568, 2026-12-02).
last-verified: 2026-11-29
owns:
  [
    "docs/domains/data-protection/**",
    "docs/operations/backups.md",
    "docs/operations/recovery-kit.md",
    "infra/catalog/recovery.yaml",
    "infra/catalog/schemas/recovery.schema.json",
    "images/kore-backup/**",
    "infra/observability/config/templates/backup-alert-rules.yaml",
    "tools/kore/src/cluster/backup-*",
    "tools/kore/src/cluster/export*",
    "tools/kore/src/cluster/restore*",
    "tools/kore/src/cluster/retained*",
    "tools/kore/src/config/backup-*",
    "tools/kore/src/config/database-backup*",
    "tools/kore/src/config/app-record-rules-backup.spec.ts",
    "tools/kore/src/config/kore-backup-dockerfile.spec.ts",
    "tools/kore/src/config/kore-backup-image-lock.spec.ts",
    "tools/kore/src/ops/recovery*",
    "tools/kore/src/ops/data-restore*",
    "tools/kore/src/platform/backup-*",
    "tools/kore/src/cli/commands-backup*",
    "tools/kore/src/security/backup-credentials*",
    "tools/kore/src/testing/data-export.fixtures*",
    "tools/kore/integration/backup-*",
    "tools/kore/integration/config/backup-*",
    "tools/kore/integration/config/kore-backup-*",
    "tools/kore/integration/images/kore-backup-*",
    "tools/kore/integration/ops/recovery*",
    "tools/kore/integration/platform/backup-*",
    "tools/kore/integration/platform/platform.status-backups*",
    "tools/*/integration/contracts/data-protection/**",
  ]
---

# Data protection and recovery

Retention keeps data when its claim goes; it is not a backup
([Separate claims from workloads and retain data by default](../../decisions/0003-separate-claims-and-retain-data.md#decision)).
Data protection and recovery is the domain that makes retained data
recoverable. It exports and restores retained databases encrypted, finds every
retained thing so nothing destroys it unseen, declares how fast each kind of
data must come back, reports a backup older than that, and defines when a
backup is restorable. Every gate that needs a backup asks this domain's one
rule.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

Decided by accepted ADRs and working in local, each with its capability id:

- **An encrypted export of retained databases** (`encrypted-data-export`).
  `kore data export` dumps each retained CloudNativePG database with
  `pg_dump`, encrypts the stream with `age` to every recipient `.sops.yaml`
  names for the environment, and writes only ciphertext plus a digest manifest
  to the gitignored `.kore/exports/<environment>/`. The manifest is the proof:
  `cluster destroy` accepts an unreachable profile only when an export still
  matches its manifest
  ([Local export and restore of retained data](decisions/0029-local-export-and-restore.md#decision)).
- **A restore into a fresh profile** (`fresh-profile-restore`).
  `kore data restore` checks the digest, lets `age` read the identity, loads
  the dump in one transaction, and refuses a database that holds tables unless
  `--overwrite-data --yes` is given ([Local export and restore of retained data](decisions/0029-local-export-and-restore.md)).
- **Retained data found, never assumed absent** (`retained-data-discovery`).
  Retained claims, labelled volume claims and every `kore-retained` volume,
  including a `Released` one whose claim is gone, block `cluster destroy` and
  are reported by `app down`. A list that cannot be read refuses
  ([Discover retained volumes by storage class](decisions/0061-retained-volumes-are-discovered-by-storage-class.md#decision)).
- **A recovery objective for every stateful component**
  (`recovery-objectives`). `infra/catalog/recovery.yaml` declares each kind of
  data's protection, schedule, recovery point, recovery time and restore test;
  validation refuses a stateful component with none, and `kore ops recovery`
  checks the file read-only
  ([Declare recovery objectives and check upgrades offline](decisions/0070-recovery-objectives-and-offline-ops-checks.md#decision)).
- **A backup freshness row** (`backup-freshness-row`). `kore platform status`
  reports an export older than the recovery point as `degraded` and names the
  command that fixes it. The row is audit-only: it never changes the exit code
  or the admission gate
  ([Report backup freshness against the recovery point objective](decisions/0074-backup-freshness-row.md#decision)).

Decided in
[Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md),
accepted on 2026-12-02 on #2568, so each of these is decided. A capability
enters `CAPABILITIES.md` only once it is decided ([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md), Refinements of
2026-11-29). Much of it is built behind `database-backups`, which is off
everywhere, and [CAPABILITIES.md](CAPABILITIES.md#not-yet-a-capability) lists
each with its items.

- **Daily vps backups.** A daily job dumps every backed-up database through
  `age` to public recipients only and writes it, write-only, to a typed target
  (`interim` or `off-host`). Retention keeps the newest 14 backups, and only the
  controller prunes. Restore, decryption and deletion run only from the
  controller. A required later change keeps the newest 3 backups on kore-nonprod, in place of 14.
- **Per-database opt-in.** `backup` on a database entry is refused on a
  `Delete` claim and without a target. Platform databases are always backed up,
  and every other database is reported unprotected.
- **Gates that need a backup.** These refuse without a restorable backup: a
  destroy, a rollout that changes a database or OpenBao, and a release that
  carries a migration, which takes one first.
- **Copies.** A scratch clone of a live database (#1657), a daily OpenBao
  snapshot and its restore, and a daily copy of the stage ledger. Database
  change safety's shadow run takes its copy from the clone, as [App migrations run before the rollout, expand first and contract after the soak](../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md)'s
  refinement of 2026-12-02 (#2505) decides, not from a restored backup.
- **Proof that restores work.** A weekly canary restore without a person, the
  restore drill and alerts when a backup fails or goes missing.

### What restorable means

Database change safety defers this rule to this domain (its charter and
glossary, [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md), #1652), and every gate that needs a backup asks it
instead of restating it. A database's newest backup is **restorable** when all
three hold:

1. its manifest's digest and size agree with the digest and size the backup
   job recorded in the freshness record for the object it uploaded, never
   with the object in the target;
2. it is under 24 hours old;
3. the backup mechanism has a recorded passing restore drill in the
   append-only drill evidence younger than 30 days.

Criterion 1 is job-attested. The digest is the one the job computed and sent
while it streamed the upload, with the checksum the target verifies on write,
and it is never read back from the target. That write checksum is not yet
built; #2535 must require it, and the activation proof must show the target
refuses a mismatched body.

The rule reads only the freshness record and the drill evidence. It never
reads the target object, never decrypts, and needs no target read and no new
credential. The record-only rule is what every gate reads; no gate reads the
target object, as decided on #2611 and recorded on #2610. Drill evidence is an
append-only record written by its owning command, from the controller's restore drills and the weekly canary restore.
A contract release is refused at the record bump without a restorable backup,
by Database change safety's contract release gate (#1579), which asks this
rule; a vps destroy (#1654) and a rollout that changes a database or OpenBao
(#1655) are refused the same way.

The owner approved this rule on #2611 (2026-11-30), and [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md) records it as
decided; [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md) is accepted on 2026-12-02 (#2568). #2535 implements the rule
behind the interface #2534 sets, and it enters `CAPABILITIES.md` as `restorable-backup` once #1652 closes.
Activation also needs the weekly canary #1663 green. Until then no gate reads
it. The local export is not a restorable backup; it counts for no gate ([Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md),
Commands).

## What it does not offer

- **Point-in-time recovery.** Data protection and recovery does not offer it
  today; it would come as a filed capability request. The recovery point is a
  daily dump, and continuous WAL archiving stays a later expand for an app that
  needs a smaller loss ([Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md)).
- **Backups of volumes that are not databases.** Not offered today; each kind
  would come as a filed capability request. A retained volume the dump cannot
  cover makes the export refuse, and destroying it stays behind `--purge-data`
  ([Local export and restore of retained data](decisions/0029-local-export-and-restore.md#consequences)).
  Velero stays a paused watch item (#1231).
- **A local backup schedule.** Not offered today; it would come as a filed
  capability request. The local schedule is an objective an operator keeps by
  running `kore data export`, not a cron
  ([Report backup freshness against the recovery point objective](decisions/0074-backup-freshness-row.md#decision)).
- **Restoring across PostgreSQL major versions.** Not offered today; it would
  come as a filed capability request. A plain dump restores to the same major
  line ([Local export and restore of retained data](decisions/0029-local-export-and-restore.md#consequences)),
  and a restore from the target refuses a mismatched major before it
  decrypts.
- **Backups of cluster state or images.** Not offered today. The k3s datastore
  and the in-cluster registry are rebuilt from git and GHCR, not backed up; a
  case for backing them up would come as a filed capability request to this
  domain or to Images.
- **Choosing or buying the off-host target.** Not this domain's: the provider is
  the owner's purchase (#2115, a reserved category under
  [Recommended decisions go to an advisor, reserved decisions to the owner](../factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md)).
  This domain declares the target as typed config and labels every report
  "mechanics proven, not off-host" until it exists.

## Next to other domains

- **Database change safety** owns migrations and the contract release gate
  (#1579). It asks this domain for the restorable rule (#1652) and the backup
  taken before a migration (#1658, an integration ticket that #2304 splits).
  Its shadow run takes its copy of the data from the scratch clone (#1657), as
  [App migrations run before the rollout, expand first and contract after the soak](../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md)'s refinement of 2026-12-02 (#2505) decides, not from a restore of
  the latest backup. This domain offers the clone.
- **Data services** owns the PostgreSQL API, its composition and the retention
  labels discovery reads (`infra/apis/postgresql/**`, [Scope PostgreSQL API permissions, status, and retained-data discovery](../data-services/decisions/0020-postgresql-api-scoped-rbac-status-and-retention.md)). The read-only
  `backup` role a dump logs in as is rendered in that composition, so it is a
  request to Data services, which #2304 files from #1644.
- **Secrets** owns OpenBao. The snapshot job logs in with a role that only
  reads the Raft snapshot (#2569, which blocks #1659). The seal key and the
  recovery shares are custody items, never data.
  `.sops.yaml`, which holds the recipients an export encrypts to, is the
  platform owner's; this domain only reads it.
- **Host and node** runs the interim target, a pinned SeaweedFS in its own
  Incus container on the host (#1668).
- **Signals and alerts** owns the one notify-only alert path and its contract;
  the backup alerts follow that contract from Grafana-managed rules and their
  own Prometheus data source, which this domain owns, under the exception that
  [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md)
  records (#1665).
- **Name serving** and the Gateway decisions own the external Gateway check.
  This domain only computes the two facts it reads: the target kind and
  whether a service has data (`config/backup-facts*`, #1656). The template that
  renders them, `platform-config/templates/backup-facts.yaml`, sits in the
  `platform-config` chart, which the context map gives to Operator portal and
  GitOps, so this charter does not claim it.
- **Platform releases** runs rollouts. #1655 refuses one that changes a
  database or OpenBao without a restorable backup; #2304 splits it.
- **Images** builds, signs and locks the `kore-backup` image by digest. This
  domain owns what the image holds and runs (`images/kore-backup/**`).
- **Admission policy** owns the constraint that admits no PersistentVolumeClaim
  in an app namespace except those CloudNativePG owns (#1666), which keeps
  every app's data in a class this domain can restore.
- **Local environment** owns `cluster destroy` and the local profile, which
  trust the verified export.
- **Factory delivery loop** runs the step on kore-agents that would copy the
  stage ledger (#1664, which #2304 splits).
- **Rebuild the box** restores OpenBao and the databases in its rebuild order
  and holds apps until they are back (#1662, #1672, [The box is rebuilt from git, GHCR and backups under a recovery hold](../../decisions/0156-the-box-is-rebuilt-from-git-ghcr-and-backups-under-a-recovery-hold.md)). It asks this
  domain for the target restore (#1650) and the snapshot restore (#1660).
- **Ship an app from push to flag-on** needs a restorable backup before a
  contract release, and an off-host target before a service with data goes
  public.

## Invariants

- **Never plaintext on disk.** An export or a backup is encrypted in memory
  before anything is written; only ciphertext and its manifest reach a disk
  ([Platform principles](../../principles/platform/README.md), Secrets live only in the secrets store;
  [Local export and restore of retained data](decisions/0029-local-export-and-restore.md#decision)).
- **Kore never reads a key.** A restore hands `age` the identity file, and
  `age` reads it
  ([Local export and restore of retained data](decisions/0029-local-export-and-restore.md#decision),
  Restore never reads keys).
- **A manifest proves a backup.** An export counts only while its artifact
  still matches the manifest's digest; a bare checksum file never counts
  ([Local export and restore of retained data](decisions/0029-local-export-and-restore.md#decision)).
- **Overwriting data takes a second opt-in.** A restore over a database that
  holds tables needs `--overwrite-data --yes`
  ([Separate claims from workloads and retain data by default](../../decisions/0003-separate-claims-and-retain-data.md#decision)).
- **Unknown is never "no data".** A retained list that cannot be read refuses,
  and an export refuses while a retained volume exists that it cannot cover
  ([Platform principles](../../principles/platform/README.md), Fail closed;
  [Discover retained volumes by storage class](decisions/0061-retained-volumes-are-discovered-by-storage-class.md#decision)).
- **Checked before any cluster.** A missing or placeholder recipient and a
  stateful component with no recovery objective are refused before any
  cluster contact
  ([Declare recovery objectives and check upgrades offline](decisions/0070-recovery-objectives-and-offline-ops-checks.md#decision)).
- **Reporting is read-only and gates nothing.** The freshness row reads
  manifest metadata and `kubectl get` only, never decrypts, and changes neither
  the exit code nor the admission gate
  ([Report backup freshness against the recovery point objective](decisions/0074-backup-freshness-row.md#decision)).
- **Every mutation names its environment.** Export and restore take
  `--environment` and run against its configured context, never the current
  one.
- **Upstream tools do the work.** `pg_dump`, `psql` and `age` run through the
  one injectable runner; kore streams between them
  ([Local export and restore of retained data](decisions/0029-local-export-and-restore.md#decision)).
- **One owner for the recipients.** The recipients come from `.sops.yaml`
  alone ([Platform principles](../../principles/platform/README.md), One owner per resource;
  [Local export and restore of retained data](decisions/0029-local-export-and-restore.md#decision)).
- **What runs a backup is what was verified.** The backup image runs by signed
  digest, never by tag
  ([Platform principles](../../principles/platform/README.md), Deploy often from one trusted release).
- **A restore is proven live, when asked.** The restore spec is a
  `*.live.spec.ts` that touches a cluster only when requested
  ([Declare recovery objectives and check upgrades offline](decisions/0070-recovery-objectives-and-offline-ops-checks.md#decision)).
- **Dark until proven.** The vps backup jobs ship behind `database-backups`
  and `openbao-snapshots`, off in every overlay; each turns on only through
  `harness flag activate` after a recorded live-run outcome
  ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof;
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision)).

## Owned code

The `owns:` globs above are the claim; the ownership check reads them. They
start from the context map, which gives this domain the `cluster/backup-*` and
`export*` modules.

- `tools/kore/src/cluster/`: the export, its manifest and recipients
  (`export*`), the local restore (`restore*`), retained-data discovery
  (`retained*`), and the backup program and its parts (`backup-*`): the S3
  client and its signing, the layout, the manifest, the restore checks,
  retention, the prune, the write-only policy and the credentials. The
  `cluster*` and `k3d-*` modules in the same code domain are Local
  environment's and are not claimed here. Once that charter claims them, the
  ownership check reports `cluster` as a straddle for the two lanes to settle.
- `tools/kore/src/config/`: the backup target and flags (`backup-target*`),
  the gate facts and their loader (`backup-facts*`), and the per-database
  opt-in (`database-backup*`, with its wiring spec in the app record rules).
- `tools/kore/src/platform/backup-*`: the freshness row and the values that
  hand the gate facts to the platform chart.
- `tools/kore/src/ops/recovery*` and `data-restore*`: the recovery objective
  check and the live restore spec.
- `tools/kore/src/cli/commands-backup*`: the controller's `backup prune` and
  `backup policy`. The Kore CLI's charter gives each domain its own
  `commands-*` module, so the check's `cli` straddle warning is expected.
- `tools/kore/src/security/backup-credentials*`: the step that applies the
  box's write-only credential, which `kore secrets backup` calls. Signals and
  alerts holds its own SMTP secret step in the same way.
  `tools/kore/src/testing/data-export.fixtures*`: the export fixtures.
- `images/kore-backup/**`, `infra/catalog/recovery.yaml` with its schema,
  `docs/operations/backups.md` and the recovery kit list.
- `infra/observability/config/templates/backup-alert-rules.yaml`: the backup
  alert rules and their data source.
- The integration specs for each of these, and
  `tools/*/integration/contracts/data-protection/**`, the contract tests this
  domain writes as a requester
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Not claimed: the `platform-config` chart's `backup-facts.yaml` template,
  inside Operator portal and GitOps' `platform-config/**` (context map); the
  `data export` and `data restore` entries in
  `commands-infra.ts`, which holds other domains' commands too;
  the `secrets backup` entry in Secrets' command module, which calls this
  domain's credential step;
  `commands-read-backup.spec.ts`, which the Kore CLI's `commands-read*` already
  holds; `tools/kore/integration/cluster-files.spec.ts`, which mixes the export
  with Local environment's destroy; the PersistentVolumeClaim constraint and
  its test objects (Admission policy); the rest of `tools/kore/src/ops/` (see
  Open questions); and `docs/operations/rebuild-the-box.md` (Rebuild the box).

## Capability requests

Data protection and recovery asks:

- **Secrets:** #2569, an OpenBao role that only reads the Raft snapshot. It
  blocks #1659.
- **Data services:** the read-only `backup` role in the PostgreSQL
  composition, which #2304 files when it splits #1644.
- **Host and node:** the interim SeaweedFS target (#1668).

#2568, the decision on [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md) that this domain's vps capabilities waited on,
was taken on 2026-12-02: [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md) is accepted. This corrects the context map's row: the Secrets request
is #2569, not #1659, which is this domain's own snapshot job. Signals and
alerts needs no request, because #1665 follows its contract. The Data services
request comes from #2304's split of #1644.

Requests filed against this domain come from Database change safety (#1652,
#1657, #1658), Rebuild the box (#1650, #1660) and Ship an app from push to
flag-on.

## Open questions

- **Who owns [Declare recovery objectives and check upgrades offline](decisions/0070-recovery-objectives-and-offline-ops-checks.md)'s offline upgrade checks?** [Declare recovery objectives and check upgrades offline](decisions/0070-recovery-objectives-and-offline-ops-checks.md) is this domain's,
  but its `kore ops inventory`, `upgrade-check` and `crd-check` compare pins,
  releases and CRDs, which is Platform releases' work. This charter claims
  only `ops/recovery*` and leaves the rest of `tools/kore/src/ops/` for the
  Platform releases lane to claim. The two lanes settle it; it asks no owner
  decision.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[Local export and restore of retained data](decisions/0029-local-export-and-restore.md),
[Discover retained volumes by storage class](decisions/0061-retained-volumes-are-discovered-by-storage-class.md),
[Declare recovery objectives and check upgrades offline](decisions/0070-recovery-objectives-and-offline-ops-checks.md)
and [Report backup freshness against the recovery point objective](decisions/0074-backup-freshness-row.md) (`accepted`), and
[Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md)
(`accepted`). [The box is rebuilt from git, GHCR and backups under a recovery hold](../../decisions/0156-the-box-is-rebuilt-from-git-ghcr-and-backups-under-a-recovery-hold.md), the rebuild under a recovery hold, binds this domain
but stays platform-wide. They move into `decisions/` here with #2431.
