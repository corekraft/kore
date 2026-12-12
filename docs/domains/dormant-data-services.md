# Data services (`data-services`)

Part of the [Context map](context-map.md).

An app claims a PostgreSQL database through a platform API and gets a fixed
connection Secret; later tiers add document, key-value, Kafka and object
stores.

- Evidence: ADRs 0008, 0020, 0024, 0048, 0049, 0137, 0139.
- Next to the 16: Database change safety owns migrations against the database
  (ADR 0171); Data protection and recovery owns its backups and restores (ADRs
  0029, 0155); Suborg tenancy owns the Organization and Service APIs (ADRs
  0115, 0165); Name serving owns the Gateway listener database routes attach to
  (ADR 0136). The Crossplane Functions release (ADR 0023) is the catalog
  engine's.
- Code: `infra/apis/postgresql/**`, `infra/charts/crossplane-postgresql-rbac/**`,
  `tools/kore/src/config/service-data.ts` and
  `tools/kore/src/platform/database-persistence*`. The Organization and Service
  compositions in `infra/charts/platform-apis/` stay with Suborg tenancy, and
  the `cluster/backup-*` and `export*` modules with Data protection and recovery.
- Items: none.
