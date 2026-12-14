# Desired state lives in the repository, except tenant state

Platform state
stays in the repository: catalogs, environment overlays, charts, and manifests
are its source of truth, and so is the record of each suborg the platform starts,
which stays in git. Decided, not yet applied until the Kore API holds tenant
state: tenant state is data in the Kore API, which keeps it in PostgreSQL and is
its only source of truth. A rebuild restores the Kore API database before a
tenant syncs ([The Kore API keeps tenant state in PostgreSQL](../../domains/kore-api/decisions/0271-the-kore-api-keeps-tenant-state-in-postgresql.md)).
Kore coordinates upstream tools (k3d, Helm, kubectl, OpenTofu, controllers) and
never reimplements their reconciliation.

Part of the [Platform principles in `AGENTS.md`](../../../AGENTS.md).
