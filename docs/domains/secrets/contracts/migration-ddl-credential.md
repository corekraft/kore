# Contract: the migration DDL credential

Status: proposed. This contract changes no overlay, render or running behaviour. `dynamic-ddl-credential` stays false in every overlay.

This page names each decision and issue below by its title, with its link.

| Name                                                                                                                                                                                                                                                                                                                      | Role here                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| [Contract (Secrets): how a migration asks OpenBao for a short-lived DDL credential](https://github.com/corekraft/kore/issues/3222)                                                                                                                                                                                        | This contract.                                                        |
| [Capability request (Secrets): OpenBao issues the migration DDL credential on demand, behind its own flag](https://github.com/corekraft/kore/issues/2725)                                                                                                                                                                 | The provider's request.                                               |
| [Capability request (Database change safety): the migration hook reads a short-lived DDL credential, behind its own flag](https://github.com/corekraft/kore/issues/2726)                                                                                                                                                  | The requester's request.                                              |
| [The migration DDL credential is issued on demand by OpenBao's database engine, behind dynamic-ddl-credential](../decisions/0218-the-migration-ddl-credential-is-issued-on-demand-by-openbao-s-database-engine-behind-dynamic-ddl-credential.md)                                                                          | The decision that sets the flag. Three of its points stay open.       |
| [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](../decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md)                                                                                                    | The decision that keeps the DML role static and names the owner role. |
| [The OpenBao static seal key is a recorded exception to no plaintext on disk](../decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)                                                                                                                                           | The decision on the static seal that unseals OpenBao.                 |
| [App migrations run before the rollout, expand first and contract after the soak](../../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md)                                                                                                                 | The decision that runs the migration hook before the rollout.         |
| [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](../decisions/0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md) | The decision that owns the Kubernetes auth method.                    |
| [Decision (credentials): the five choices for the migration DDL credential](https://github.com/corekraft/kore/issues/3454#issuecomment-7452809834)                                                                                                                                                                        | The decision on five choices.                                         |
| [Decision (rotation): the root login's password is rotated at setup and after each restore, with no interval](https://github.com/corekraft/kore/issues/2725#issuecomment-8083618722)                                                                                                                                      | The decision on the root login's rotation.                            |

Secrets is the provider. It owns OpenBao's database engine and its Kubernetes auth. Database change safety is the requester. Its migration hook makes the calls.

The requester writes the contract test under [the convention](../../../agents/contract-tests.md). The consumer test, `tools/kore/integration/contracts/database-change/migration-ddl-credential.spec.ts`, runs against a stub OpenBao. This page does not replace it.

## Request path

The hook calls OpenBao in three steps, in order, over TLS to the OpenBao service in the platform namespace.

1. **Log in.** `POST /v1/auth/kubernetes/login` with the JSON body `{"role": "<service>-migrate", "jwt": "<projected ServiceAccount token>"}`. The response carries `auth.client_token` and `auth.lease_duration`.
2. **Read the credential.** `GET /v1/database/creds/<database>-ddl` with the header `X-Vault-Token: <client_token>`. `<database>-ddl` is the DDL role's name. The role split gives its Secret that name ([the PostgreSQL contract](../../../../infra/apis/postgresql/tests/contract.md)).
3. **Revoke on exit.** `PUT /v1/sys/leases/revoke` with `{"lease_id": "<lease_id>"}`. Then `POST /v1/auth/token/revoke-self` revokes the client token. The hook makes both calls after it reads a credential. It makes them on success and on failure.

The pinned OpenTofu config owns the Kubernetes auth method. No decision names the `<service>-migrate` role, so its owner is open (see What stays open).

The hook calls no other path. Its token's policy allows the read of that one path. Who writes that policy, and who grants the revoke call, is open (see What stays open).

## Identity

- The hook's identity is its ServiceAccount, `<service>-migrate`, in the application namespace ([the migration template](../../../../infra/charts/golden-path-workload/templates/migration.yaml)). The Kubernetes auth role binds that ServiceAccount name and that namespace, and nothing else.
- The pod keeps `automountServiceAccountToken: false`. The login needs a token, so the hook must mount a projected ServiceAccount token. The migration template mounts it only when `dynamic-ddl-credential` is on, at `/var/run/secrets/kore/openbao/token`. With the flag off, the pod mounts no token, so the login cannot run.
- The template sets no audience. The token carries the API server's default audience. Whether the Kubernetes auth role accepts that audience is open (see What stays open).
- The hook never requests the DML role's credential.

## Response

The consumer relies on four fields of the step 2 response: `lease_id` (string), `lease_duration` (integer seconds), `data.username` and `data.password`. It ignores every other field. It keeps the password in process memory only. It uses the password to connect the migration. It drops the password when the migration exits.

## Lifetime

- The DDL role's lease is 900 seconds (15 minutes), both its default and its maximum, with no renewal.
- The migration Job's `activeDeadlineSeconds` is 900 ([the chart values](../../../../infra/charts/golden-path-workload/values.yaml)). The hook reads the credential after the Job starts, just before the first migration statement. So the lease ends no earlier than the deadline. A longer deadline needs a longer lease.
- The hook never renews. The lease ends the login's ability to log in again; it does not end a session already connected. The bound on how long a session runs is the deadline. The pod ends at `activeDeadlineSeconds`, and its connection closes with it.
- Whether the engine's revocation also ends a connected session is open. The live proof must check it, as the decision in the table requires. The migration runs under its advisory lock, and it writes a row to `schema_migrations`, so a rerun is safe.
- The revoke on exit only drops the login early. The lease ends at 900 seconds whether or not the hook revokes.

## Database side

The login is a member of the DDL role `app_ddl`, and `app_ddl` is a member of the owner role `app`. PostgreSQL refuses to drop a role that still owns objects. So, before its first DDL statement the hook runs `SET ROLE app`. The objects the migration creates then belong to `app`. The login owns nothing, so OpenBao drops it when the lease ends. The live proof checks that OpenBao drops the expired login.

## The engine login's grant

A statement in `spec.bootstrap.initdb.postInitSQL` or `spec.bootstrap.initdb.postInitApplicationSQL` of the Cluster grants `app_ddl` to the login `WITH ADMIN OPTION`, in the form `GRANT app_ddl TO <login> WITH ADMIN OPTION`.

Each entry of `spec.bootstrap.initdb.postInitSQL` and `spec.bootstrap.initdb.postInitApplicationSQL` is exactly one of these four statements:

- `CREATE ROLE app_ddl`
- `GRANT <owner> TO app_ddl`, where `<owner>` is `bootstrap.initdb.owner`
- `CREATE ROLE <login> LOGIN CREATEROLE NOSUPERUSER`
- `GRANT app_ddl TO <login> WITH ADMIN OPTION`

After `LOGIN`, the create of the login may name the words `CREATEROLE`, `NOCREATEROLE`, `SUPERUSER`, `NOSUPERUSER`, `PASSWORD NULL` and `PASSWORD <value>`. The contract fails a login that lacks `CREATEROLE`, a login with `SUPERUSER` and a login with a password. It fails any other word.

The contract fails each other bootstrap statement. It also fails an entry with two statements. It fails `spec.bootstrap.initdb.postInitTemplateSQL`, any key that ends in `Refs`, and `spec.bootstrap.initdb.import`, because it cannot read them.

The contract states four rules. They apply to `postInitSQL` and `postInitApplicationSQL` together:

1. At most one entry creates a login. A second `CREATE ROLE` of a login fails, even when it names the same login.
2. No entry stands two times. The same statement is not an entry twice, in one key or in both keys.
3. Each `GRANT app_ddl TO <grantee> WITH ADMIN OPTION` names as its grantee the login that the create entry names. Without a create entry, each such grant fails.
4. An earlier entry creates each role that a GRANT names. The owner role, `bootstrap.initdb.owner`, is the one exception. The contract reads the entries in this order: all of `postInitSQL`, then all of `postInitApplicationSQL`.

The method below comes from [Decision (credentials): the method for the engine login, an addition of 2026-12-27](https://github.com/corekraft/kore/issues/3454#issuecomment-8123500680). The login can create and remove short-lived logins that have the rights of the database owner.

### A new database

- The cluster bootstrap step is `spec.bootstrap.initdb.postInitSQL`. It runs as the cluster superuser.
- It creates the DDL role `app_ddl` and makes it a member of the owner role, `bootstrap.initdb.owner`.
- It creates the engine login with `CREATEROLE`, without superuser rights and without a password.
- It grants `app_ddl` to the login `WITH ADMIN OPTION`, in the form `GRANT app_ddl TO <login> WITH ADMIN OPTION`.
- `spec.managed.roles` does not name the login. The role step of the operator leaves the login's memberships as they are. It names `app_ddl` with `inRoles: [app]`, and the operator adopts the role that the bootstrap made.
- The engine makes each short-lived login a member of `app_ddl`. The migration hook runs `SET ROLE app`, as the Database side section says.
- The first password comes from the first-value step of [Decision (credentials): the five choices for the migration DDL credential](https://github.com/corekraft/kore/issues/3454#issuecomment-7452809834).

### A database that stands

The bootstrap SQL does not run on it. The step is one kore command. It holds the statements that create the login and make the grant, and it holds the read-back and the way back. `app_ddl` exists before the step, because the flag needs `database-role-split`. The cluster superuser runs the statements once. The read-back shows that the login has `CREATEROLE`, has no superuser rights and holds `ADMIN OPTION` on `app_ddl`. The way back ends each live short-lived login first. Then it removes the grant and the login. It does not use `CASCADE`. An agent or a person starts the command with the yes that this record names: on nonprod, owner-main says yes; on production, the owner says yes. Nobody types SQL by hand, and no code runs this step by itself. The command does not exist yet. [request(data-services): a database claim makes a login for the OpenBao database engine behind dynamic-ddl-credential](https://github.com/corekraft/kore/issues/9268) builds it.

### Turn-on watch

The turn-on work holds this watch: the members of `app_ddl` are only the engine login and the logins of live leases.

## Sealed or refused

- **Sealed.** A sealed OpenBao answers `503` to the login and to the read, and issues no credential. The hook exits nonzero before any migration statement, so the hook writes no `schema_migrations` row. Its message names the cause, a sealed OpenBao. The message reads `OpenBao is sealed: unseal it through the static seal, as the secrets domain's static seal key decision records, then rerun the sync.`
- **Refused:** A `403` (permission denied) on the login or the read means one of three things. The JWT fails the check. The role does not bind this ServiceAccount. The policy does not allow the path. The hook exits nonzero before any migration statement. It fails closed.

The refusal message names authentication and the fix. It says to check that the Kubernetes auth role binds `<service>-migrate` in this namespace. It also says to check the projected token's audience and the policy.

- **Unreachable or unexpected.** A network error, a timeout, or any other status fails closed. The message names OpenBao and the fix. It says: check the OpenBao service, its TLS certificate and the network path from the migration's namespace, then rerun the sync. The only retry is the Job's own backoff.
- In each case, the hook fails the sync, and the old pods keep serving. Running applications keep their static DML credential, and they do not stop.

## Never written

The credential never goes to a Kubernetes Secret, a file, a log or argv. The migration receives it in process memory only.

## What stays open

The decisions named in the table settle the four points below. The contract does not depend on them:

- **The root login.** The engine connects with a dedicated login. It has `CREATEROLE` and is not a superuser. Only OpenBao holds its password. OpenBao rotates it once at setup, and again after each restore. There is no periodic rotation.
- **The engine's owner.** The pinned OpenTofu vault provider owns the engine's connection and its roles, beside the KV mount and the Kubernetes auth method. Each apply that configures the engine is an OpenTofu apply, and it uses the short-lived operator token. [The pinned OpenTofu vault config owns OpenBao's secret/ KV v2 mount and Kubernetes auth method, beside the kore-suborgs role and templated policy](../decisions/0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md) sets the token. `generate-root` makes it from the recovery shares. Stream it through stdin to the apply, never write it to disk, and revoke it after the run.
- **The scope.** Each database claim gets its own engine.
- **The first password.** The person who runs the apply ceremony supplies the root login's first value once, through stdin. After a restore, the cluster superuser resets the login, the person supplies a new first value, and OpenBao rotates it.

Still open. No decision assigns these yet:

- who owns the `<service>-migrate` Kubernetes auth role, its policy and its revoke grant, and the audience of the projected token. A new decision settles them. The contract's wire facts do not change with that owner.
- the Data services login. The composition declares no login for the engine yet. The flag stays off until then. The request is [request(data-services): a database claim makes a login for the OpenBao database engine behind dynamic-ddl-credential](https://github.com/corekraft/kore/issues/9268).
- the restore role. Data protection and recovery receives [request(data-protection): accept the restore role of the database engine's root login (request from Secrets)](https://github.com/corekraft/kore/issues/9422). The repair does not wait for that answer.

## The contract test

Database change safety writes the contract test against a stub OpenBao. The stub answers the steps above. Secrets runs the test locally as evidence, and it does not edit the test. The spec `tools/kore/integration/config/migration-ddl-credential-contract.spec.ts` checks only that this page names each fact above. It is not the contract test.
