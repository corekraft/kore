---
status: proposed
summary: A migration asks OpenBao's database engine for a DDL credential that lives for minutes, fails closed when OpenBao is sealed, and the flag that turns it on stays false until a live outcome; the engine's root login, its owner, its first password and its rotation are decided, with no periodic rotation, and the Data services login is still open.
date: 2026-12-05
last-verified: 2026-12-26
---

# ADR 0218: The migration DDL credential is issued on demand by OpenBao's database engine, behind dynamic-ddl-credential

Source: [`infra/plans/19-capability-tiers.md` § Tier 2 queue](../../../../infra/plans/19-capability-tiers.md#tier-2-queue), for [Capability request (Secrets): OpenBao issues the migration DDL credential on demand, behind its own flag (for #1605)](https://github.com/corekraft/kore/issues/2725), under ticket [Move the DDL credential to OpenBao dynamic credentials, behind its own flag](https://github.com/corekraft/kore/issues/1605). The request path is settled in full by [Contract (Secrets): how a migration asks OpenBao for a short-lived DDL credential (for #2725 and #2726)](https://github.com/corekraft/kore/issues/3222).

Refines: [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md), which plans dynamic DDL credentials after the role split has soaked and says its own ADR comes first. Builds on [The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md) (the seal) and [App migrations run before the rollout, expand first and contract after the soak](../../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md) (the migration hook and its two roles).

## Status

Proposed for [Capability request (Secrets): OpenBao issues the migration DDL credential on demand, behind its own flag](https://github.com/corekraft/kore/issues/2725). Five choices are decided by the [credential decision](https://github.com/corekraft/kore/issues/3454#issuecomment-7452809834), and the root rotation by the [rotation decision](https://github.com/corekraft/kore/issues/2725#issuecomment-8083618722). The method of the engine login is set by [Decision (credentials): the method for the engine login, an addition of 2026-12-27](https://github.com/corekraft/kore/issues/3454#issuecomment-8123500680). This record stays proposed: the Data services login and the live proof are not built yet.

## Context

[App migrations run before the rollout, expand first and contract after the soak](../../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md) runs the migration as a PreSync hook under the DDL role, and that role's password is a Secret that External Secrets generates in the application namespace and rotates every 30 days. [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) plans to replace that long-lived DDL password with a credential OpenBao issues on demand, for minutes, and keeps the DML role static. OpenBao starts sealed after every restart and unseals itself from the static seal key ([The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)), so a sealed OpenBao can issue nothing.

[Contract (Secrets): how a migration asks OpenBao for a short-lived DDL credential (for #2725 and #2726)](https://github.com/corekraft/kore/issues/3222) is the contract the migration and the Secrets side build against. This ADR records the path and the choices that cannot be settled alone; [Contract (Secrets): how a migration asks OpenBao for a short-lived DDL credential (for #2725 and #2726)](https://github.com/corekraft/kore/issues/3222) settles the wire details (identity, response and lease lifetime).

## Decision

- **One engine per database claim.** Each database claim gets its own OpenBao database secrets engine (PostgreSQL). The engine holds one connection to that claim's cluster. On request, it creates a short-lived login that is a member of the owner role, as the DDL role is today. Each credential is a lease: it expires, and OpenBao drops the login when it does. PostgreSQL refuses to drop a role that still owns objects, so a migration that creates tables under the login would leave it in place. The creation statements must therefore hand ownership to the owner role (for example with `SET ROLE` before the migration's DDL). [Contract (Secrets): how a migration asks OpenBao for a short-lived DDL credential (for #2725 and #2726)](https://github.com/corekraft/kore/issues/3222) settles how, and the live proof checks that an expired login is dropped.
- **The engine's root login.** The engine connects with a dedicated login. It has `CREATEROLE` and is not a superuser. Only OpenBao holds its password. No person and no repository holds it. The person who runs the apply ceremony supplies the first value once through stdin. OpenBao then rotates it at once. The cluster bootstrap step creates the login and grants it `ADMIN OPTION` on `app_ddl`, the DDL role. A statement in `spec.bootstrap.initdb.postInitSQL` or `spec.bootstrap.initdb.postInitApplicationSQL` of the Cluster grants `app_ddl` to the login `WITH ADMIN OPTION`, in the form `GRANT app_ddl TO <login> WITH ADMIN OPTION`. The cluster superuser runs that grant once, at cluster creation, and the login keeps it for the cluster's life. Data services owns the code of that grant, so its request goes to Data services before the build. Repair after a restore repeats the first-value step: the cluster superuser resets the login, the person supplies a new first value, and OpenBao rotates it.
- **The root login's rotation.** OpenBao rotates the root login's password once at the setup, straight after the first value is supplied. It rotates again after each restore. There is no periodic rotation: no schedule and no rotation at each apply. The team reopens this when OpenBao can schedule that rotation itself.
- **The engine's configuration.** The pinned OpenTofu vault provider owns the engine's connection and its roles. It does so beside the KV mount and the Kubernetes auth method ([The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md)).
- **The apply's identity.** Each apply that configures the engine is an OpenTofu apply, and it uses the short-lived operator token. [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md) sets the token. `generate-root` makes it from the recovery shares. Stream it through stdin to the apply, never write it to disk, and revoke it after the run.
- **The request path.** The migration hook authenticates to OpenBao with Kubernetes auth as its own ServiceAccount (the shape [Reference app database access and schema migration](../../data-services/decisions/0024-reference-app-database-access.md) gives the hook). Its token's policy reads only that role's credential path. The hook reads the credential once into process memory, runs the migration, and revokes its lease on exit. It creates no Kubernetes Secret and writes no file, and the credential never reaches git.
- **A sealed or refused OpenBao fails closed.** A sealed OpenBao answers 503 and issues nothing, so the request exits nonzero before any migration statement. The failure names the cause and the fix (unseal OpenBao through the static seal, [The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)). A refused login fails the same way, naming the authentication. The PreSync hook then fails the sync, and the old pods keep serving ([App migrations run before the rollout, expand first and contract after the soak](../../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md)). Running applications keep their static DML credential and are not stopped.
- **One flag, false where declared.** `dynamic-ddl-credential` is false in the local, managed-example and vps overlays. Only `harness flag activate` turns it on, after a recorded live-run outcome (AGENTS.md). It requires `openbao` and `database-role-split`, applies to vps, and is not applicable to local or managed-example, as `openbao-snapshots` is. With the flag off, the composition, the chart and the render stay as they are today.
- **Not changed here.** The DML role stays static ([Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md)). The composition (`infra/apis/postgresql`, Data services) and the migration hook (`infra/charts/golden-path-workload`, Golden-path app kit) are other domains' code. With the flag on, the composition already drops the generated DDL password. It declares no login for the engine yet. Data services receives that login's request in [request(data-services): a database claim makes a login for the OpenBao database engine behind dynamic-ddl-credential](https://github.com/corekraft/kore/issues/9268). The hook's side is tracked in [Capability request (Database change safety): the migration hook reads a short-lived DDL credential, behind its own flag](https://github.com/corekraft/kore/issues/2726). The migration hook still takes its login, `PGUSER` and `PGPASSWORD`, from the `<service>-db-app` Secret. The flag does not change that Secret.

## The engine login's method

The login can create and remove short-lived logins that have the rights of the database owner. The method comes from [Decision (credentials): the method for the engine login, an addition of 2026-12-27](https://github.com/corekraft/kore/issues/3454#issuecomment-8123500680). The contract page names the statements of each step.

### A new database

- The cluster bootstrap step is `spec.bootstrap.initdb.postInitSQL`. It runs as the cluster superuser.
- It creates the DDL role `app_ddl` and makes it a member of the owner role, `bootstrap.initdb.owner`.
- It creates the engine login with `CREATEROLE`, without superuser rights and without a password.
- It grants `app_ddl` to the login `WITH ADMIN OPTION`, in the form `GRANT app_ddl TO <login> WITH ADMIN OPTION`.
- `spec.managed.roles` does not name the login. It names `app_ddl` with `inRoles: [app]`, as it does now, and the operator adopts the role that the bootstrap made.
- The engine makes each short-lived login a member of `app_ddl`. The migration hook runs `SET ROLE app`.

### A database that stands

The bootstrap SQL does not run on it. The step is one kore command. It holds the statements that create the login and make the grant, and it holds the read-back and the way back. `app_ddl` exists before the step, because the flag needs `database-role-split`. The cluster superuser runs the statements once. The read-back shows that the login has `CREATEROLE`, has no superuser rights and holds `ADMIN OPTION` on `app_ddl`. The way back ends each live short-lived login first. Then it removes the grant and the login. It does not use `CASCADE`. An agent or a person starts the command with the yes that this record names: on nonprod, owner-main says yes; on production, the owner says yes. Nobody types SQL by hand, and no code runs this step by itself. The command does not exist yet. [request(data-services): a database claim makes a login for the OpenBao database engine behind dynamic-ddl-credential](https://github.com/corekraft/kore/issues/9268) builds it.

The turn-on work holds this watch: the members of `app_ddl` are only the engine login and the logins of live leases.

## Live proof

1. The bootstrap succeeds.
2. The grant still stands after the role step of the operator and after a restart.
3. The short-lived login drops at the end of the lease, also when the role step of the operator ran during the lease. The proof checks that the engine roles revoke with an explicit `DROP ROLE` statement, and that an open session of the login does not stop the drop.
4. The DDL lease expires.
5. The DML role cannot change the schema.
6. A sealed OpenBao issues no credential.
7. The `ADMIN OPTION` grant holds on the PostgreSQL major version in use.

## Open decisions

These choices are not settled by this record.

- **The Data services login.** The [request(data-services): a database claim makes a login for the OpenBao database engine behind dynamic-ddl-credential](https://github.com/corekraft/kore/issues/9268) is open. The request closes when the composition passes the contract test with its flag on. The flag stays off until then.
- **The restore role.** Data protection and recovery receives [request(data-protection): accept the restore role of the database engine's root login (request from Secrets)](https://github.com/corekraft/kore/issues/9422). The repair uses that restore role and does not wait for that answer.

## Consequences

- With the flag on, no long-lived DDL password sits in an application namespace.
- Migrations need OpenBao unsealed. A sealed OpenBao stops migrations, not running applications.
- One engine per database claim, so one apply configures the engines of several claims.
- The live proof, after the consumers merge, checks each line under Live proof.
- With the flag off the render is byte-identical to main.
