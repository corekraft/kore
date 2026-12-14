---
status: proposed
summary: A migration asks OpenBao's database engine for a DDL credential that lives for minutes, fails closed when OpenBao is sealed, and the flag that turns it on stays false until a live outcome; the root credential holder, its rotation and the engine's owner are open for the owner.
date: 2026-12-05
last-verified: 2026-12-05
---

# ADR 0218: The migration DDL credential is issued on demand by OpenBao's database engine, behind dynamic-ddl-credential

Source: [`infra/plans/19-capability-tiers.md` § Tier 2 queue](../../../../infra/plans/19-capability-tiers.md#tier-2-queue), for [issue #2725](https://github.com/corekraft/kore/issues/2725) (ticket #1605). The request path is [#3222](https://github.com/corekraft/kore/issues/3222)'s to settle in full.

Refines: [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md), which plans dynamic DDL credentials after the role split has soaked and says its own ADR comes first. Builds on [The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md) (the seal) and [App migrations run before the rollout, expand first and contract after the soak](../../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md) (the migration hook and its two roles).

## Status

Proposed on 2026-12-05 for #2725. The three open choices below are the owner's, so this ADR is not accepted until the owner decides them.

## Context

[App migrations run before the rollout, expand first and contract after the soak](../../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md) runs the migration as a PreSync hook under the DDL role, and that role's password is a Secret that External Secrets generates in the application namespace and rotates every 30 days. [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) plans to replace that long-lived DDL password with a credential OpenBao issues on demand, for minutes, and keeps the DML role static. OpenBao starts sealed after every restart and unseals itself from the static seal key ([The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)), so a sealed OpenBao can issue nothing.

#3222 is the contract the migration and the Secrets side build against. This ADR records the path and the choices that cannot be settled alone; #3222 settles the wire details (identity, response and lease lifetime).

## Decision

- **The engine issues a role per database.** OpenBao's database secrets engine (PostgreSQL) holds one connection to the platform cluster and creates, on request, a short-lived login that is a member of the owner role, as the DDL role is today. Each credential is a lease: it expires, and OpenBao drops the login when it does. PostgreSQL refuses to drop a role that still owns objects, so a migration that creates tables under the login would leave it in place. The creation statements must therefore hand ownership to the owner role (for example with `SET ROLE` before the migration's DDL). #3222 settles how, and the live proof checks that an expired login is dropped.
- **The request path.** The migration hook authenticates to OpenBao with Kubernetes auth as its own ServiceAccount (the shape [Reference app database access and schema migration](../../data-services/decisions/0024-reference-app-database-access.md) gives the hook). Its token's policy reads only that role's credential path. The hook reads the credential once into process memory, runs the migration, and revokes its lease on exit. It creates no Kubernetes Secret and writes no file, and the credential never reaches git.
- **A sealed or refused OpenBao fails closed.** A sealed OpenBao answers 503 and issues nothing, so the request exits nonzero before any migration statement. The failure names the cause and the fix (unseal OpenBao through the static seal, [The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)). A refused login fails the same way, naming the authentication. The PreSync hook then fails the sync, and the old pods keep serving ([App migrations run before the rollout, expand first and contract after the soak](../../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md)). Running applications keep their static DML credential and are not stopped.
- **One flag, false everywhere.** `dynamic-ddl-credential` is declared false in every overlay and turns on only through `harness flag activate`, after a recorded live-run outcome (AGENTS.md). It requires `openbao` and `database-role-split`, applies to vps, and is not applicable to local or managed-example, as `openbao-snapshots` is. With the flag off, the composition, the chart and the render stay as they are today.
- **Not changed here.** The DML role stays static ([Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md)). The composition (`infra/apis/postgresql`, Data services) and the migration hook (`infra/charts/golden-path-workload`, Golden-path app kit) are other domains' code. The hook's side is tracked on #2726, and the composition's request is not yet filed.

## Open decisions

These choices are reserved to the owner, and this ADR does not settle them.

- **Who holds the root credential.** The engine connects to PostgreSQL with a login that may create roles. Recommendation: a dedicated login with `CREATEROLE`, not superuser, whose password only OpenBao holds, never a person and never the repository. Not decided.
- **How the root credential rotates.** Recommendation: OpenBao rotates its own root password on a schedule, so no person sets it. Rotation has an operator and a recovery cost, so the owner decides. Not decided.
- **Who owns the engine's configuration.** The connection and the roles could be OpenBao's self-initialisation or the pinned OpenTofu vault provider ([The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md), proposed [the kore-suborgs role and its templated policy are OpenTofu's, as the fallback of 0167](../../../decisions/0212-the-kore-suborgs-role-and-its-templated-policy-are-opentofu-s-as-the-fallback-of-0167.md)). Recommendation: OpenTofu, one owner beside the mount and the auth method. Hard to undo once the flag turns on. Not decided.

## Consequences

- With the flag on, no long-lived DDL password sits in an application namespace.
- Migrations need OpenBao unsealed. A sealed OpenBao stops migrations, not running applications.
- The live proof, after the consumers merge, checks that the DDL lease expires, that the DML role cannot change the schema, and that a sealed OpenBao issues no credential.
- With the flag off the render is byte-identical to main.
