---
status: accepted
summary: The Kore API is the only source of truth for tenant objects, which it keeps in PostgreSQL; the Kore repository keeps platform state and the record of each suborg the platform starts.
date: 2026-12-12
last-verified: 2026-12-13
---

# ADR 0271: The Kore API keeps tenant state in PostgreSQL

Source: [Spec: the Kore API keeps tenant state as data, and app repositories register their own services](https://github.com/corekraft/kore/issues/5190), its first decision. Ticket: [Write the ADR that keeps tenant state in PostgreSQL, and change the AGENTS.md rule](https://github.com/corekraft/kore/issues/5214).

Refines: [The box is rebuilt from git, GHCR and backups under a recovery hold](../../../decisions/0156-the-box-is-rebuilt-from-git-ghcr-and-backups-under-a-recovery-hold.md)

## Context

A service is a record file in the Kore repository today. Its merge needs a ticket, a writer, a judge and a full test run. A service record is tenant data, so an app team cannot register its own services. Databases, names, grants and secret references follow the same path.

The [AGENTS.md](../../../../AGENTS.md) rule "Desired state lives in the repository" says that catalogs, environment overlays, charts and manifests are the source of truth. Tenant objects would no longer follow that rule.

Tenant state would leave git. A rebuild of the box restores git, GHCR and backups under a recovery hold, so it must restore the Kore API database as well.

## Decision

- The Kore API keeps tenant state in PostgreSQL. It is the only source of truth for tenant objects: services, databases, names, grants and secret references.
- The Kore repository keeps the platform state and the record of each suborg that the platform starts.
- A rebuild restores the Kore API database before any tenant syncs.
- The AGENTS.md rule "Desired state lives in the repository" states this limit. Platform state stays in the repository. Tenant state is data in the Kore API. That rule is now [Each app requests its desired state from its own repository](../../../principles/platform/app-requests-its-desired-state.md).

## Consequences

- The rebuild order changes. Tenant state is no longer in git, so the rebuild restores the Kore API database before it syncs any tenant.
- The recovery hold does not cover this yet. The 2026-12-10 refinement of [The box is rebuilt from git, GHCR and backups under a recovery hold](../../../decisions/0156-the-box-is-rebuilt-from-git-ghcr-and-backups-under-a-recovery-hold.md) says the hold covers only the platform-configuration project. A tenant sync through a suborg project is not held. A ticket for that case exists now: [Extend the rebuild hold to the AppProject of each suborg](https://github.com/corekraft/kore/issues/5302). This ADR does not claim that the hold protects tenant syncs.
- The gap is open. Two tickets close it: [Extend the rebuild hold to the AppProject of each suborg](https://github.com/corekraft/kore/issues/5302) holds each suborg's sync until the restore ends, and [Back up the Kore API database off host and test its restore before a tenant syncs](https://github.com/corekraft/kore/issues/5235) orders the Kore API database restore ahead of any tenant sync. The four chain tickets below build the Kore API and do not close the gap. No source switch of a suborg turns on before the hold extension lands.
- The chain tickets are:
  - [feat(kore-api): build the Kore API app from the Kotlin BFF template with a health route](https://github.com/corekraft/kore/issues/5241)
  - [feat(kore-api): add the Kore API Service record and its database claim in the nonprod and prod overlays, flag off](https://github.com/corekraft/kore/issues/5242)
  - [feat(kore-api): add the off-host backup and a restore test for the Kore API database](https://github.com/corekraft/kore/issues/5243)
  - [feat(kore-api): keep a source switch for each suborg in the database, off by default](https://github.com/corekraft/kore/issues/5328)
- This ADR names no hard limit and no money. The off-host backup spend stays an owner item, as the spec lists it.
