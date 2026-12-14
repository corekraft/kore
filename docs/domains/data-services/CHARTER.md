---
status: active
summary: Data services runs the PostgreSQL platform API an app claims its database through, the namespaced claim, the Crossplane composition that renders the database, the connection Secret, the scoped rights and labels the API renders, and the reference app's access to its database. It offers PostgreSQL only; the other data services, the tenancy tiers and the database routes wait on proposed ADRs. It does not run a migration, a backup, a restore or a Gateway listener.
last-verified: 2026-11-30
owns:
  [
    "docs/domains/data-services/**",
    "infra/apis/postgresql/**",
    "infra/charts/crossplane-postgresql-rbac/**",
    "tools/kore/src/config/service-data.ts",
    "tools/kore/src/platform/database-persistence*",
    "tools/*/integration/contracts/data-services/**",
    "tools/kore/integration/platform/platform.postgresql-dynamic-ddl.spec.ts",
  ]
---

# Data services

An app that needs a database claims one through a platform API, and the
platform gives it a fixed connection Secret. Data services is the domain that
runs that API: the namespaced PostgreSQL claim, the Crossplane composition that
renders the database behind it, the connection Secret, the scoped rights and
labels the API renders, and the reference app's access to its database. It
decides what an app may claim and what the platform renders for the claim. It
does not decide what a schema change does
([Database change safety](../database-change/CHARTER.md)), what a backup or a
restore does ([Data protection and recovery](../data-protection/CHARTER.md)) or
which Gateway carries a database's name
([Name serving](../name-serving/CHARTER.md)).

It is a dormant domain: it has accepted ADRs and owned code but no item in the
owner's map, so it has no lane until the owner ranks it or one of its items
([Dormant domains](../dormant-domains.md)).

Read [`AGENTS.md`](../../../AGENTS.md), then the
[context map](../context-map.md), then this charter, then this domain's
[glossary](GLOSSARY.md) and [capabilities](CAPABILITIES.md)
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).

## What it offers

- **A PostgreSQL database claimed through a platform API** (capability
  `postgresql-platform-api`). An app declares a namespaced
  `PostgreSQLInstance.platform.kore.dev` claim with portable inputs only:
  service class, storage size, connection Secret name, PostgreSQL compatibility
  version and retention policy. Provider settings stay in the environment's
  composition. Decided by
  [Expose PostgreSQL as a namespaced Crossplane platform API](decisions/0008-crossplane-postgresql-platform-api.md#decision)
  (accepted).
- **Scoped rights, projected health and retention labels** (capability
  `postgresql-api-scoped-status-retention`). The API's Crossplane Secret rule
  has no `update` verb and is bound per namespace. The composition copies the
  database's phase and endpoint onto the claim's status and sets a
  `DatabaseHealthy` condition, so a failure surfaces. The database's volumes
  carry the retention label that discovery reads. Decided by
  [Scope PostgreSQL API permissions, status, and retained-data discovery](decisions/0020-postgresql-api-scoped-rbac-status-and-retention.md#decision)
  (accepted). What is retained and what `app down` reports is Data protection
  and recovery's, under
  [Discover retained volumes by storage class](../data-protection/decisions/0061-retained-volumes-are-discovered-by-storage-class.md#decision).
- **The reference app's database access** (capability
  `reference-app-database-access`). The reference app authenticates with
  SCRAM-SHA-256 through a minimal client, takes its password by a Secret
  reference, and is ready only when an authenticated `SELECT 1` succeeds.
  Decided by
  [Reference app database access and schema migration](decisions/0024-reference-app-database-access.md#decision)
  (accepted). Its migration hook is Database change safety's, under
  [App migrations run before the rollout, expand first and contract after the soak](../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md)
  (proposed).

### Waiting on proposed ADRs

Three pieces rest on decisions that are not yet accepted, so they are not
capabilities. A capability enters `CAPABILITIES.md` only once an accepted ADR
or a closed decision item decides it ([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md), Refinements of 2026-11-29).

- **Tenancy tiers** ([Tier data services between per-claim instances, shared stores, and dedicated tenant stores](decisions/0048-data-service-tenancy-tiers.md),
  `proposed`): shared Kafka and object stores per environment, and a dedicated
  store for a tenant root.
- **The other data services** ([Implement local data services with SeaweedFS, Strimzi, FerretDB, and Valkey](decisions/0049-data-store-implementations.md),
  `proposed`): the document, key-value, Kafka and object stores.
- **Database routes** ([The PostgreSQL composition becomes a chart that takes database routes behind database-routes](decisions/0137-the-postgresql-composition-becomes-a-chart-that-takes-database-routes-behind-database-routes.md)
  and [Each database gets a TLS route in its own namespace for Postgres 17 and 18 behind database-routes](decisions/0139-each-database-gets-a-tls-route-in-its-own-namespace-for-postgres-17-and-18-behind-database-routes.md),
  both `proposed`): a certificate from the local CA and one TLS route per
  database, on the flag `database-routes`.

## What it does not offer

Each line below is "not today". Each would come as a filed capability request,
unless it restates a rule cited beside it.

- **Shared or dedicated Kafka and object stores, and dedicated stores for a
  tenant root.** Not offered today; the tiers are
  [Tier data services between per-claim instances, shared stores, and dedicated tenant stores](decisions/0048-data-service-tenancy-tiers.md) (proposed). The
  Organization resource that a tenant root would request one through belongs to
  Suborg tenancy ([Scope the Organization and Service platform APIs to the cluster](../suborgs/decisions/0115-scope-the-organization-and-service-platform-apis-to-the-cluster.md#decision),
  accepted).
- **Document, key-value, Kafka and object stores.** Not offered today; their
  implementations are [Implement local data services with SeaweedFS, Strimzi, FerretDB, and Valkey](decisions/0049-data-store-implementations.md)
  (proposed). Upstream MongoDB or Redis is an exception that [Implement local data services with SeaweedFS, Strimzi, FerretDB, and Valkey](decisions/0049-data-store-implementations.md) says needs
  its own ADR.
- **A database reachable by name.** Not offered today: the TLS route and the
  certificate are [Each database gets a TLS route in its own namespace for Postgres 17 and 18 behind database-routes](decisions/0139-each-database-gets-a-tls-route-in-its-own-namespace-for-postgres-17-and-18-behind-database-routes.md)
  and [The PostgreSQL composition becomes a chart that takes database routes behind database-routes](decisions/0137-the-postgresql-composition-becomes-a-chart-that-takes-database-routes-behind-database-routes.md),
  both proposed.
- **A provider setting in a claim.** Restates a decided rule: the claim takes
  portable inputs only, and provider settings stay in environment compositions
  ([Expose PostgreSQL as a namespaced Crossplane platform API](decisions/0008-crossplane-postgresql-platform-api.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Applications use open standards).
- **Helm or an application's release owning the composed database.** Restates a
  decided rule: Crossplane owns the composed database, and the claim lives in
  the application's release
  ([Expose PostgreSQL as a namespaced Crossplane platform API](decisions/0008-crossplane-postgresql-platform-api.md#decision);
  [AGENTS.md](../../principles/platform/README.md), One owner per resource).
- **Removing a workload's data with its workload.** Restates a decided rule:
  `kore app down` removes only the workload release and lists what is retained,
  and destruction needs consent, with a second opt-in for retained data
  ([Scope PostgreSQL API permissions, status, and retained-data discovery](decisions/0020-postgresql-api-scoped-rbac-status-and-retention.md#decision);
  [AGENTS.md](../../principles/safety/README.md), Destruction requires consent).
- **A password in a file, in git or as a value.** Restates a decided rule: the
  password reaches the reference app only through a `secretKeyRef`
  ([Reference app database access and schema migration](decisions/0024-reference-app-database-access.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Secrets live only in the secrets store).
- **Authentication other than SCRAM-SHA-256, or `verify-full`, in the reference
  app.** Restates a decided rule: the client fails closed, accepts only
  SCRAM-SHA-256 and rejects any `sslmode` other than `require` or `disable`
  ([Reference app database access and schema migration](decisions/0024-reference-app-database-access.md#decision)).
- **Migrations, backups and restores.** Not this domain's. The migration hook and
  the rules a migration obeys are
  [Database change safety](../database-change/CHARTER.md)'s; the backups and the
  restorable rule are [Data protection and recovery](../data-protection/CHARTER.md)'s.

## Next to other domains

- **Database change safety** owns migrations against the database and the
  migration hook a workload renders
  ([App migrations run before the rollout, expand first and contract after the soak](../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md),
  proposed). This domain renders the DDL and DML roles in its composition; that
  domain decides what the roles may do.
- **Data protection and recovery** owns backups and restores of retained
  databases ([Local export and restore of retained data](../data-protection/decisions/0029-local-export-and-restore.md#decision),
  accepted; [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](../data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md#decision),
  proposed),
  and the discovery of retained resources, including what `kore app down` keeps
  and reports ([Discover retained volumes by storage class](../data-protection/decisions/0061-retained-volumes-are-discovered-by-storage-class.md#decision),
  accepted). It reads the retention labels this domain renders.
- **Suborg tenancy** owns the Organization and Service platform APIs
  ([Scope the Organization and Service platform APIs to the cluster](../suborgs/decisions/0115-scope-the-organization-and-service-platform-apis-to-the-cluster.md#decision))
  and the suborg namespace a claim lives in
  ([A suborg is the namespace, quota and trust boundary of its services](../suborgs/decisions/0165-a-suborg-is-the-namespace-quota-and-trust-boundary-of-its-services.md),
  accepted).
- **Name serving** owns the shared Gateway and the `postgres` listener on it
  ([The shared Gateway serves database routes on a loopback 5432 passthrough listener behind database-routes](../name-serving/decisions/0136-the-shared-gateway-serves-database-routes-on-a-loopback-5432-passthrough-listener-behind-database-routes.md),
  proposed). This domain owns each database's TLS route on that listener
  ([Each database gets a TLS route in its own namespace for Postgres 17 and 18 behind database-routes](decisions/0139-each-database-gets-a-tls-route-in-its-own-namespace-for-postgres-17-and-18-behind-database-routes.md),
  proposed).
- **Catalog engine** owns the Crossplane Functions release and its readiness
  ([Crossplane Functions are their own release with readiness checks](../catalog-engine/decisions/0023-crossplane-functions-own-release-and-readiness.md#decision),
  accepted). The functions run this domain's composition.
- **Operator portal and GitOps** runs the Argo CD that syncs the API's
  configuration-phase release by digest
  ([Deliver platform configuration through the platform Argo CD](../portal/decisions/0043-platform-configuration-through-argo-cd.md#decision)),
  and Backstage's database rides this domain's claim.
- **Golden-path app kit** claims a database through this API, under the rule
  in [Reference app database access and schema migration](decisions/0024-reference-app-database-access.md#decision),
  and its chart renders the migration hook that Database change safety decides.
- **Local environment** runs `kore local up`, which applies the local
  composition ([Expose PostgreSQL as a namespaced Crossplane platform API](decisions/0008-crossplane-postgresql-platform-api.md)). The overlays that turn the API on in local are its.

## Invariants

- **Apps claim PostgreSQL through the namespaced platform API.** The claim is a
  `PostgreSQLInstance` with portable inputs only
  ([Expose PostgreSQL as a namespaced Crossplane platform API](decisions/0008-crossplane-postgresql-platform-api.md#decision)).
- **Crossplane owns the composed database, not Helm.** The claim lives in the
  application's release, and the database it composes does not
  ([Expose PostgreSQL as a namespaced Crossplane platform API](decisions/0008-crossplane-postgresql-platform-api.md#decision);
  [AGENTS.md](../../principles/platform/README.md), One owner per resource).
- **Provider settings stay in environment compositions.** The application names
  no provider, and each environment's composition publishes the same connection
  Secret schema and readiness contract
  ([Expose PostgreSQL as a namespaced Crossplane platform API](decisions/0008-crossplane-postgresql-platform-api.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Applications use open standards).
- **The API's Secret rule has no `update` verb, and binds per namespace.** Each
  namespace the chart lists gets the role, and an empty list binds the whole
  cluster ([Scope PostgreSQL API permissions, status, and retained-data discovery](decisions/0020-postgresql-api-scoped-rbac-status-and-retention.md#decision)).
- **Database failure surfaces on the claim.** The claim's status carries the
  database's phase and a `DatabaseHealthy` condition, so a failure is reported
  instead of waiting on an auto-ready claim
  ([Scope PostgreSQL API permissions, status, and retained-data discovery](decisions/0020-postgresql-api-scoped-rbac-status-and-retention.md#decision)).
- **The claim's volumes carry the retention label.** The Cluster's volumes are
  labelled `platform.kore.dev/retention` with the claim's policy
  ([Scope PostgreSQL API permissions, status, and retained-data discovery](decisions/0020-postgresql-api-scoped-rbac-status-and-retention.md#decision)).
- **The password reaches the app by reference only.** `PGPASSWORD` comes from a
  `secretKeyRef`, and the connection Secret carries the password Secret's name,
  never its value ([Reference app database access and schema migration](decisions/0024-reference-app-database-access.md#decision);
  [AGENTS.md](../../principles/platform/README.md), Secrets live only in the secrets store).
- **The reference app fails closed.** It accepts only SCRAM-SHA-256, rejects any
  `sslmode` other than `require` or `disable`, and under `require` sends no
  credential when the server offers no TLS
  ([Reference app database access and schema migration](decisions/0024-reference-app-database-access.md#decision)).
- **Readiness is an authenticated query.** A missing password, rejected
  credentials or an unreachable server make the reference app's `/readyz` return
  503 ([Reference app database access and schema migration](decisions/0024-reference-app-database-access.md#decision)).
- **Pinned versions.** The API's chart and the composition's operator use exact
  versions ([Platform principles](../../principles/platform/README.md), Pin everything).

## Owned code

The `owns:` globs above are the claim; the ownership check reads them. Each glob
is one the context map's Code line gives this domain, plus this domain's own
folder and its contract tests
([context map](../context-map.md#cross-domain-products)). Matching has no
negation, so no glob reaches a file another charter owns.

- `docs/domains/data-services/**`: this charter, its capabilities and glossary,
  and the decisions it moves in later
  ([#2439](https://github.com/corekraft/kore/issues/2439)).
- `infra/apis/postgresql/**`: the claim's definition, the composition, its
  database-role and database-route compositions (the roles are rendered here,
  what they may do is Database change safety's), the local composition and the
  chart's values and tests.
- `infra/charts/crossplane-postgresql-rbac/**`: the scoped rights the API's
  Crossplane role grants.
- `tools/kore/src/config/service-data.ts`: the service-data values the API takes.
- `tools/kore/src/platform/database-persistence*`: the database persistence
  checks.
- `tools/*/integration/contracts/data-services/**`: the contract tests this
  domain writes as a requester
  ([Work is shaped as decision, contract, flagged implementation, live proof and activation](../../decisions/0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)).
- Not claimed, each named by another charter or left open:
  - `infra/environments/local/**`: Local environment's, which the context map
    gives it, including the local overlays of the API.
  - `apps/reference/**`: the reference app's code. Golden-path app kit's charter
    says its database access is this domain's
    ([Reference app database access and schema migration](decisions/0024-reference-app-database-access.md#decision)),
    but the Code line does not name the path. See open questions.
  - `infra/charts/platform-apis/`: the Organization and Service compositions,
    Suborg tenancy's ([Scope the Organization and Service platform APIs to the cluster](../suborgs/decisions/0115-scope-the-organization-and-service-platform-apis-to-the-cluster.md#decision)).
  - `cluster/backup-*` and the `export*` modules: Data protection and recovery's.
  - The configuration-phase release that carries the API and its Argo CD
    Application: Operator portal and GitOps'
    ([Deliver platform configuration through the platform Argo CD](../portal/decisions/0043-platform-configuration-through-argo-cd.md#decision)).
  - `tools/kore/src/config/service-data.spec.ts`,
    `tools/kore/src/platform/platform.postgresql-api.spec.ts` and
    `tools/kore/src/platform/platform.database.live.spec.ts`: the specs beside
    the owned modules that the Code line does not name. See open questions.
- Straddling: none. Each file in the trees this domain holds, `infra/apis/postgresql/`
  included, is named by the context map for this domain.

## Capability requests

Data services files requests against:

- **Name serving:** the database listener on the shared Gateway that a database
  route attaches to ([The shared Gateway serves database routes on a loopback 5432 passthrough listener behind database-routes](../name-serving/decisions/0136-the-shared-gateway-serves-database-routes-on-a-loopback-5432-passthrough-listener-behind-database-routes.md),
  proposed). The map's row is `data-services | name-serving (ADR 0139)`, and
  Name serving's charter owns the listener.

Requests filed against Data services, per the context map and the open issues:

- **Data protection and recovery:** the read-only `backup` role rendered in the
  PostgreSQL composition, which #2304 files when it splits #1644.
- **Golden-path app kit:** a shared session store, if #1841 chooses PostgreSQL.
  It is conditional on that choice.

Database change safety files against this domain under
[App migrations run before the rollout, expand first and contract after the soak](../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md)
(the map's row `database-change | data-services (ADR 0171)`). The role split it
decides is built, and this domain only renders the roles. No filed request text
was found while drafting this charter, so none is listed above. The unclaimed
files are open questions, not requests.

## Open questions

- **Who owns the reference app's code?** `apps/reference/**` holds the database
  client that
  [Reference app database access and schema migration](decisions/0024-reference-app-database-access.md#decision)
  describes. Golden-path app kit's charter says its database access is this
  domain's. The map's Code line does not name the path, so this charter does not
  claim it. The owner or the lead decides whether it joins `owns:` or stays with
  another domain.
- **Which specs join `owns:`?** `tools/kore/src/config/service-data.spec.ts`,
  `tools/kore/src/platform/platform.postgresql-api.spec.ts` and
  `tools/kore/src/platform/platform.database.live.spec.ts` test this domain's
  modules, and Name serving's charter gives this domain
  `tools/kore/src/config/platform-domain-database-routes.spec.ts`. The Code line
  names none of them, so none is claimed here.
- **Who owns the service-class instances?**
  [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md)
  is accepted (2026-12-02) and platform-wide (classification list). It binds five domains,
  this one among them, and says the PostgreSQL composition derives its instance
  count from the claim's `serviceClass`. The flag
  `postgresql-service-class-instances` has no owner in `infra/catalog/flags.yaml`,
  and the code cites [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md) for the value it passes. The owner decides whether
  that instance rule becomes a capability here.
- **Who owns the flag `database-routes`?** It gates
  [The PostgreSQL composition becomes a chart that takes database routes behind database-routes](decisions/0137-the-postgresql-composition-becomes-a-chart-that-takes-database-routes-behind-database-routes.md)
  and [Each database gets a TLS route in its own namespace for Postgres 17 and 18 behind database-routes](decisions/0139-each-database-gets-a-tls-route-in-its-own-namespace-for-postgres-17-and-18-behind-database-routes.md),
  both proposed, and `infra/catalog/flags.yaml` names no owner. Name serving's
  capabilities name it too. The owner decides which domain holds it before
  either ADR is accepted.
- **Which homonym pairs go on the context map's list?** Name serving's **Route**
  already covers a `TLSRoute` for one database, so a database route is the same
  meaning and is linked, not listed as a pair
  ([GLOSSARY.md](GLOSSARY.md), Database route). The pairs this glossary uses are
  _tier_, which the context map already lists, and _dedicated store_ against
  Suborgs' **Dedicated tier**, which it does not yet list.
  [#2573](https://github.com/corekraft/kore/issues/2573) decides the list.
- **Who asks for the edge to Operator portal and Local environment?** The map's
  Operator portal row files only against Identity, and its Local environment row
  files against images, names-certificates, cli and catalog-engine. Neither files
  against this domain, so neither is a product in
  [CAPABILITIES.md](CAPABILITIES.md). Either may ask for the edge through the
  context map; if one does, the capability's products list gains it.

## Decisions

This domain's ADRs, from
[`docs/decisions/classification.yaml`](../../decisions/classification.yaml):
[Expose PostgreSQL as a namespaced Crossplane platform API](decisions/0008-crossplane-postgresql-platform-api.md),
[Scope PostgreSQL API permissions, status, and retained-data discovery](decisions/0020-postgresql-api-scoped-rbac-status-and-retention.md)
and
[Reference app database access and schema migration](decisions/0024-reference-app-database-access.md) (`accepted`),
and
[Tier data services between per-claim instances, shared stores, and dedicated tenant stores](decisions/0048-data-service-tenancy-tiers.md),
[Implement local data services with SeaweedFS, Strimzi, FerretDB, and Valkey](decisions/0049-data-store-implementations.md),
[The PostgreSQL composition becomes a chart that takes database routes behind database-routes](decisions/0137-the-postgresql-composition-becomes-a-chart-that-takes-database-routes-behind-database-routes.md)
and
[Each database gets a TLS route in its own namespace for Postgres 17 and 18 behind database-routes](decisions/0139-each-database-gets-a-tls-route-in-its-own-namespace-for-postgres-17-and-18-behind-database-routes.md)
(`proposed`). They stay where they are until
[#2439](https://github.com/corekraft/kore/issues/2439) moves them into
`decisions/` here, so the links above name their current paths.

## Challenger sign-off

Pending. The lead runs the challenger from another product once this pull
request is green, and the sign-off is recorded on the pull request.
