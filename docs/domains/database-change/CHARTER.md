---
status: active
summary: Database change safety runs an app's schema migrations before its rollout and keeps every normal release backward compatible, so a change never takes an app down; a contract that removes data ships alone, after a soak and a restorable backup.
last-verified: 2026-11-29
owns:
  [
    "docs/domains/database-change/**",
    "tools/kore/src/delivery/migration-*",
    "tools/kore/src/delivery/n1-check*",
    "tools/kore/src/delivery/sql-lexer*",
    "tools/kore/src/delivery/statement-class*",
    "tools/kore/src/delivery/contract-trailers*",
    "tools/kore/src/config/app-soak*",
    "tools/kore/src/config/database-role-split-args*",
    "tools/kore/integration/delivery/eval-migrations.spec.ts",
    "tools/kore/integration/config/database-role-split-flag.spec.ts",
    "tools/kore/integration/config/platform-config-delivery-role-split.spec.ts",
    "tools/kore/integration/platform/platform.postgresql-database-role-split.spec.ts",
    "tools/kore/integration/platform/fixtures/postgresql-role-split-flag-on.yaml",
    "tools/kore/integration/app/reference-database-roles.spec.ts",
    "tools/*/integration/contracts/database-change/**",
  ]
---

# Database change safety

An app that owns a database changes its schema as it ships. Database change
safety is the domain that makes that change safe: each release's migrations run
once, before its new pods roll, under a credential only migrations hold; a
normal release only adds to the schema, so the release before it still runs;
and a change that removes data ships alone, later, once the release that last
used the data has soaked and a restorable backup exists.

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

Everything below is decided in
[App migrations run before the rollout, expand first and contract after the soak](decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md),
accepted on 2026-12-02 on #2505, so each line below is decided. A capability
enters `CAPABILITIES.md` only once it is decided ([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md), Refinements of
2026-11-29); each line names the capability id it has there.

- **Migrations run before the rollout** (`migration-before-rollout`). A Sync-phase
  hook Job runs the release's migrate command from the release's own image,
  by digest, before new pods roll; a failed migration fails the sync and the old
  pods keep serving. The hook template is Golden-path app kit's chart
  (`golden-path-workload`, built by #1570); this domain owns the contract it
  holds: idempotent, under an advisory lock, recorded in `schema_migrations`.
  It ships behind `app-delivery`.
- **A migration credential and a runtime credential**
  (`database-role-split`). The migration hook connects as a DDL role and the
  running app as a DML-only role, so a buggy release cannot drop a table at run
  time. Each password is generated and rotated in the cluster, and a rotation
  rolls only that role's consumers. Built by #1584 and #1598 behind the
  `database-role-split` flag, which is off everywhere; its live proof is part of
  #1603.
- **Normal releases carry only expand migrations**
  (`expand-only-releases`). The platform workflow's eval classifies each
  migration file `expand` or `contract` against a static allowlist of expand
  DDL, failing closed on anything it cannot read, records the result in the
  `migration-plan` attestation, refuses a contract migration in a release that
  is not a contract release, and keeps migration files append-only. For an app
  with a database it runs the previous release's suite against the new
  migrations on a scratch database (the N-1 check). Built by #1564.
- **A contract release ships alone** (`contract-release`). A data contract
  carries contract migrations only and touches nothing but the migrations and
  tests; a code contract retires a flag and carries no migration. Each names
  the release in which the thing was last used and states its soak window in
  head-commit trailers. The declaration and the per-rollout soak verdict are
  built (#1564, #1535); the gate that reads the soak, the revert history and
  whether the database has a restorable backup, as Data protection and
  recovery defines it
  ([Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md#decision),
  #1652), is #1579.
- **A shadow migration before the real one** (`shadow-migration`). An earlier
  Sync-phase hook runs the release's migrations, schema or data, on a copy of the
  database and runs the previous and new suites against the result; the real
  migration runs only when it passed. #1586 builds it. Where the copy comes
  from is #2505's question.
- **Recorded break-glass** (`break-glass`). An emergency release may skip the
  shadow run, and only the shadow run. Every use is recorded (who, when, which
  release, why), appended and never edited, and shown in the owner digest; a use
  with no reason is refused. #1587 builds it.

## What it does not offer

- **Rolling a migration back.** Database change safety does not offer it today;
  it would come as a filed capability request. A revert returns the release's
  digest and leaves the schema as it is, which an expand-only release makes
  safe.
- **Running migrations at pod start or from inside the app.** Not offered
  today; it would come as a filed capability request. A startup step would run
  once per replica and tie pod start to DDL
  ([Reference app database access and schema migration](../data-services/decisions/0024-reference-app-database-access.md#decision)).
- **Break-glass past the shadow run.** Break-glass does not bypass the
  signature, the attestations, the expand allowlist or the backup precondition
  today; extending it would come as a filed capability request.
- **Migrations for stores other than PostgreSQL.** Not offered today. The
  document, key-value, Kafka and object stores Data services may add would each
  come as a filed capability request.
- **The platform's own database upgrades.** Not offered today. Upgrading
  CloudNativePG, the PostgreSQL composition or a platform database such as
  Keycloak's is a platform rollout, which Platform releases and the catalog
  engine run, with Data protection and recovery's backup first (#1655).
- **Holding the migration credential outside the app's namespace.** Not offered
  today. Moving the DDL credential to OpenBao's short-lived database
  credentials is filed with Secrets (#1605).

## Next to other domains

- **Data services** owns the PostgreSQL API: the database claim, its connection
  Secret and the composition that renders the DDL and DML roles
  (`infra/apis/postgresql/**`, [Reference app database access and schema migration](../data-services/decisions/0024-reference-app-database-access.md)). This domain decides what the two roles
  may do and owns the flag-specific code that turns them on; it never claims the
  composition.
- **Data protection and recovery** owns backups, restores, the scratch clone and
  the rule for a restorable backup ([Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md)). This domain reads them: the
  contract release gate asks whether the backup is restorable (#1652), the
  shadow run takes its copy from Data protection (the clone of #1657, as [App migrations run before the rollout, expand first and contract after the soak](decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md)
  's refinement decides), and the backup taken as the first hook of a migrating
  release is theirs (#1658).
- **Golden-path app kit** owns the workload chart and its migration hook
  template (`infra/charts/golden-path-workload/templates/migration.yaml`) with
  its render specs. A hook this domain needs in that chart is a request to its
  owner (#2506, the shadow hook).
- **App release pipeline** opens the bump that a contract gate refuses, watches
  the Application and records reverts (#1577), which the gate reads.
- **Images** runs the platform workflow that signs the `migration-plan`
  attestation (#1565); this domain owns what the attestation says.
- **Secrets** holds credentials in OpenBao (#1605).
- **Ship an app from push to flag-on** proves migrations end to end on a real
  app (#1580, #1581).
- **Contract** means two things: here, a schema change that removes data
  (_contract migration_, _contract release_); in Factory delivery loop, a
  render-only step of a capability's chain
  ([context map](../terms-with-two-meanings.md)).

## Invariants

- **Schema changes before the rollout, not at pod start.** A failed migration
  fails the release instead of leaving pods on the wrong schema
  ([Reference app database access and schema migration](../data-services/decisions/0024-reference-app-database-access.md#decision),
  Migration).
- **A migration reruns safely.** A run takes one transaction under an advisory
  lock and applies only unrecorded ids, so a rerun or a concurrent run is safe
  ([Reference app database access and schema migration](../data-services/decisions/0024-reference-app-database-access.md#decision);
  [AGENTS.md](../../principles/safety/README.md), Idempotent and resumable).
- **What runs the migration is what was verified.** The hook runs the
  release's image by signed digest, never by tag
  ([Platform principles](../../principles/platform/README.md), Deploy often from one trusted release).
- **Unknown is refused.** A statement or file the checks cannot classify is
  treated as the unsafe kind, never assumed safe
  ([Platform principles](../../principles/platform/README.md), Fail closed).
- **Removing data takes more than a release.** A change that drops retained
  data is data destruction, so it never rides in a normal release and needs its
  own gate ([Safety principles](../../principles/safety/README.md), Destruction requires
  consent, data destruction requires more;
  [Separate claims from workloads and retain data by default](../../decisions/0003-separate-claims-and-retain-data.md#decision)).
- **The checks are read-only.** Classifying migrations, the N-1 check and the
  contract checks read the diff and are handed a scratch database; they create
  and destroy nothing themselves
  ([Safety principles](../../principles/safety/README.md), Read-only by default, explicit to
  mutate).
- **Checked before any sync.** A release's migrations are classified and its
  contract declaration checked in the eval, before anything reaches a cluster
  ([Safety principles](../../principles/safety/README.md), Validate before touching a cluster).
- **Credentials stay off disk and out of git.** The DDL and DML passwords are
  generated in the cluster and read through Secret references, never written to
  git or to a file in plaintext
  ([Platform principles](../../principles/platform/README.md), Secrets live only in the secrets store).
- **One owner per credential.** Each generated role Secret has exactly one
  owner ([Platform principles](../../principles/platform/README.md), One owner per resource).
- **Dark until proven.** The role split and the delivery that runs the hook ship
  behind `database-role-split` and `app-delivery`, off in every overlay; each
  turns on only through `harness flag activate` after a recorded live-run
  outcome ([Platform principles](../../principles/platform/README.md), A change activates in stages, each on proof;
  [Live proof gates activation, not merge](../../decisions/0077-live-proof-gates-activation-not-merge.md#decision)).
- **No SQL parser dependency.** The statement splitter and the allowlist use
  the Node standard library ([Code principles](../../principles/code/README.md), Minimal
  dependencies).

## Owned code

The `owns:` globs above are the claim; the ownership check reads them.

- `tools/kore/src/delivery/`: the migration checks the app eval calls (the
  carrier, the file and statement classification, the SQL lexer, the plan, the
  release rules and paths, the N-1 check) and the contract release trailers.
  The rest of the code domain (the eval itself, attestations, candidates, the
  flags manifest, the safety-pattern trailer) is for the charters next door, so
  the ownership check reports `delivery` as a straddle for them to settle.
- `tools/kore/src/config/app-soak*`: the per-rollout soak verdict a contract
  release waits on (#1535). `database-role-split-args*`: the value that turns
  the role split on in the PostgreSQL API ([App migrations run before the rollout, expand first and contract after the soak](decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md), Role passwords).
- The role split's integration specs and fixture, and the eval's migrations
  integration spec.
- `tools/*/integration/contracts/database-change/**`: the contract tests this
  domain writes as a requester
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Not claimed: the workload chart's migration hook template and its render
  specs (Golden-path app kit's chart); the PostgreSQL composition, its RBAC
  chart and values (Data services); the reference app's migrate runner and
  Helm hook (`apps/reference/`, [Reference app database access and schema migration](../data-services/decisions/0024-reference-app-database-access.md)); the eval fixture app in
  `tools/kore/integration/delivery/fixtures/`, which the whole eval reads.

## Capability requests

Database change safety asks:

- **Data protection and recovery:** the scratch copy the shadow run uses
  (#1657), the restorable-backup rule the contract gate reads (#1652) and the
  backup taken before a migration (#1658).
- **App release pipeline:** the revert record and Application watch the
  contract gate reads (#1577, which already blocks #1579).
- **Golden-path app kit:** #2506, the workload chart runs a shadow migration
  hook before the migration hook. It blocks #1586.
- **Secrets:** the short-lived DDL credential (#1605).

#2505, which accepted [App migrations run before the rollout, expand first and contract after the soak](decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md) on 2026-12-02, is filed with them.
This corrects the context map, which names only Data protection (#1579), Data
services and Secrets (#1605). Data services is a neighbour, not a request: the
role split it renders is built. Requests filed against this domain come from
App release pipeline (migrations before the rollout) and Ship an app from push
to flag-on.

## Open questions

- None. Where the shadow copy comes from was open under #2505; [App migrations run before the rollout, expand first and contract after the soak](decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md)'s
  refinement of 2026-12-02 decides it. The shadow run clones the live primary
  ([Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md), #1657) and does not restore a backup, so no hook in the cluster
  decrypts a backup.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[App migrations run before the rollout, expand first and contract after the soak](decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md)
(`accepted`). It moves into `decisions/` here with #2423.
