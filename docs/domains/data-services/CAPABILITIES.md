---
status: active
summary: The capabilities Data services offers, each with its status written by harness capability status from its evidence, its flag, the products it serves and its items; the PostgreSQL platform API, its scoped rights and labels, and the reference app's database access are decided by accepted "Expose PostgreSQL as a namespaced Crossplane platform API", "Scope PostgreSQL API permissions, status, and retained-data discovery" and "Reference app database access and schema migration", and the tenancy, store and database-route decisions are still proposed, so they are not capabilities yet.
last-verified: 2026-11-30
capabilities:
  [
    {
      id: postgresql-platform-api,
      title: "An app claims a PostgreSQL database through a namespaced platform API with a fixed connection Secret",
      status: decided,
      flag: none,
      flag-reason: "No flag of its own: “Expose PostgreSQL as a namespaced Crossplane platform API” decides the claim with none. The release that renders the API is delivered under platform-argocd-delivery, which Operator portal and GitOps owns.",
      products: [data-services, golden-path, database-change, data-protection],
      items: [],
      decided-by: [8],
      environments: {},
    },
    {
      id: postgresql-api-scoped-status-retention,
      title: "The PostgreSQL API narrows its Secret rights, projects database health onto the claim and labels the volumes it keeps",
      status: decided,
      flag: none,
      flag-reason: "No flag of its own: “Scope PostgreSQL API permissions, status, and retained-data discovery” decides the rights, the status and the labels with none. The discovery that reads the labels is Data protection's capability under “Discover retained volumes by storage class”.",
      products: [data-services, data-protection],
      items: [],
      decided-by: [20],
      environments: {},
    },
    {
      id: reference-app-database-access,
      title: "The reference app connects to its database with SCRAM-SHA-256, takes its password by reference and is ready only when an authenticated query succeeds",
      status: decided,
      flag: none,
      flag-reason: "No flag of its own: “Reference app database access and schema migration” decides the reference app's access with none. Its migration hook is Database change safety's under “App migrations run before the rollout, expand first and contract after the soak”.",
      products: [data-services, golden-path],
      items: [],
      decided-by: [24],
      environments: {},
    },
  ]
---

# Data services capabilities

Each capability's `status` is written by `harness capability status --write`
from its evidence, never by hand
([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md),
Refinements of 2026-11-29). What each one offers and refuses is in the
[charter](CHARTER.md).

All three capabilities are decided by accepted ADRs and have no items, so the
status command writes `decided` for each. None has a flag of its own, so none
has an activation under `environments`.

## postgresql-platform-api

An app declares a namespaced `PostgreSQLInstance` claim with portable inputs
only: service class, storage size, connection Secret name, PostgreSQL
compatibility version and retention policy. Crossplane composes the database
from the claim, and the claim lives in the application's release.

- **Decided by**
  [Expose PostgreSQL as a namespaced Crossplane platform API](decisions/0008-crossplane-postgresql-platform-api.md#decision)
  (accepted): "Crossplane v2 defines a namespaced `PostgreSQLInstance`
  API", "The API exposes only portable inputs", and "The composed database is
  owned by Crossplane, not Helm".
- **Flag:** none of its own. The release that renders the API is delivered under
  `platform-argocd-delivery`, whose capability
  ([Operator portal and GitOps](../portal/CAPABILITIES.md), `config-phase-delivered-by-argocd`)
  belongs to that domain.
- **Products:** Data services itself; Golden-path app kit, whose BFF claims a
  database; Database change safety, which migrates the database; Data protection
  and recovery, which backs it up. The map's Operator portal row files only
  against Identity, so portal is not a product here.
- **Items:** none open.
- **Environments:** none activated; it has no flag of its own.

## postgresql-api-scoped-status-retention

The API gives Crossplane the Secret rights it needs and no more, projects the
database's health onto the claim, and labels the volumes the claim keeps.

- **Decided by**
  [Scope PostgreSQL API permissions, status, and retained-data discovery](decisions/0020-postgresql-api-scoped-rbac-status-and-retention.md#decision)
  (accepted): the Secret rule "drops `update`", the role is bound "per
  namespace", a `DatabaseHealthy` condition surfaces failures, and the
  `Cluster`'s volumes carry the retention label.
- **Flag:** none of its own.
- **Products:** Data services itself; Data protection and recovery, whose
  retained-data discovery reads the labels. The map's Local environment row does
  not file against Data services, so it is not a product here; see the open
  question in the [charter](CHARTER.md#open-questions).
- **Items:** none open. Discovery of what is retained, and what `app down`
  reports, is Data protection's capability
  ([Discover retained volumes by storage class](../data-protection/decisions/0061-retained-volumes-are-discovered-by-storage-class.md#decision),
  accepted), which this capability does not decide.
- **Environments:** none activated; it has no flag of its own.

## reference-app-database-access

The reference app reaches its database through a minimal client, and its
readiness is an authenticated query, not a socket being open.

- **Decided by**
  [Reference app database access and schema migration](decisions/0024-reference-app-database-access.md#decision)
  (accepted): "Client: a minimal std-lib PostgreSQL client",
  "only SCRAM-SHA-256 (other methods error)", "`PGPASSWORD` comes from a
  `secretKeyRef`, never a value", and "`databaseReady()` connects,
  authenticates, and runs `SELECT 1`".
- **Flag:** none of its own.
- **Products:** Data services itself; Golden-path app kit, whose BFF claims its
  database under the same rule
  ([Reference app database access and schema migration](decisions/0024-reference-app-database-access.md#decision)).
- **Items:** none open. The migration hook [Reference app database access and schema migration](decisions/0024-reference-app-database-access.md) also describes is Database
  change safety's, under
  [App migrations run before the rollout, expand first and contract after the soak](../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md),
  which is `proposed`; it is not this capability.
- **Environments:** none activated; it has no flag of its own.

## Not yet a capability

These rest on decisions that are not accepted, so they are not on the list above.
A capability enters this list only once an accepted ADR or a closed decision item
decides it ([Each domain keeps its own charter, capabilities, glossary and ADRs](../../decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md), Refinements of 2026-11-29).

- **Tenancy tiers** ([Tier data services between per-claim instances, shared stores, and dedicated tenant stores](decisions/0048-data-service-tenancy-tiers.md),
  `proposed`). One instance per claim is what [Expose PostgreSQL as a namespaced Crossplane platform API](decisions/0008-crossplane-postgresql-platform-api.md) composes today. Shared
  Kafka and object stores per environment, and a dedicated store for a tenant
  root, are proposed. Once accepted, the capability is `decided-by: [48]`.
- **The document, key-value, Kafka and object store implementations**
  ([Implement local data services with SeaweedFS, Strimzi, FerretDB, and Valkey](decisions/0049-data-store-implementations.md), `proposed`).
  Once accepted, the capability is `decided-by: [49]`, with a flag only if the
  decision names one.
- **Database routes** ([The PostgreSQL composition becomes a chart that takes database routes behind database-routes](decisions/0137-the-postgresql-composition-becomes-a-chart-that-takes-database-routes-behind-database-routes.md)
  and [Each database gets a TLS route in its own namespace for Postgres 17 and 18 behind database-routes](decisions/0139-each-database-gets-a-tls-route-in-its-own-namespace-for-postgres-17-and-18-behind-database-routes.md),
  both `proposed`). They ride `database-routes`, which `infra/catalog/flags.yaml`
  declares without an owner. Once accepted, the capability lists both,
  `decided-by: [137, 139]`; the charter's open questions say who owns the flag.
