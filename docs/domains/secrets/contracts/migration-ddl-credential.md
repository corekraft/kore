# Contract: the migration DDL credential

Status: proposed, with [ADR 0218](../decisions/0218-the-migration-ddl-credential-is-issued-on-demand-by-openbao-s-database-engine-behind-dynamic-ddl-credential.md), recorded by #3222 for #2725 (Secrets) and #2726 (Database change safety). It changes no overlay, render or running behaviour: `dynamic-ddl-credential` stays false in every overlay.

The provider is Secrets: OpenBao's database engine and its Kubernetes auth. The requester is Database change safety: the migration hook. The contract test is the requester's to write ([the convention](../../../agents/contract-tests.md)); it is requested in a separate issue and this page does not stand in for it.

## Request path

The hook makes three calls to OpenBao, in order, over TLS to the OpenBao service in the platform namespace.

1. **Log in.** `POST /v1/auth/kubernetes/login` with the JSON body `{"role": "<service>-migrate", "jwt": "<projected ServiceAccount token>"}`. The response carries `auth.client_token` and `auth.lease_duration`. The Kubernetes auth method is the pinned OpenTofu config's ([ADR 0207](../decisions/0207-the-pinned-opentofu-vault-config-owns-openbao-s-secret-kv-v2-mount-and-kubernetes-auth-method-beside-the-kore-suborgs-role-and-templated-policy.md)). The `<service>-migrate` role is not in that ADR, so its owner is open (see What stays open).
2. **Read the credential.** `GET /v1/database/creds/<database>-ddl` with the header `X-Vault-Token: <client_token>`. `<database>-ddl` is the DDL role's name, the name the role split gives its Secret ([the PostgreSQL contract](../../../../infra/apis/postgresql/tests/contract.md)).
3. **Revoke on exit.** `PUT /v1/sys/leases/revoke` with `{"lease_id": "<lease_id>"}`, then `POST /v1/auth/token/revoke-self` for the client token. The hook makes both calls after a credential was read, on success and on failure.

The hook calls no other path. Its token's policy reads `database/creds/<database>-ddl` and nothing else on the engine. Who writes that policy, and the grant for the revoke call, is open (see What stays open).

## Identity

- The hook's identity is its ServiceAccount, `<service>-migrate` in the application namespace ([the migration template](../../../../infra/charts/golden-path-workload/templates/migration.yaml)). The Kubernetes auth role binds that ServiceAccount name and that namespace, and nothing else.
- Today the migration pod sets `automountServiceAccountToken: false`, so it has no token to present. For the login in step 1 the hook must mount a projected ServiceAccount token whose audience is open (see What stays open). That template change belongs to Database change safety (#2726).
- The hook never requests the DML role's credential.

## Response

The consumer relies on four fields of the step 2 response: `lease_id` (string), `lease_duration` (integer seconds), `data.username` and `data.password`. It ignores every other field. It keeps the password in process memory only, uses it to connect the migration, and drops it when the migration exits.

## Lifetime

- The DDL role's lease is 900 seconds (15 minutes), both its default and its maximum, with no renewal.
- The migration Job's `activeDeadlineSeconds` is 900 ([the chart values](../../../../infra/charts/golden-path-workload/values.yaml)). The hook reads the credential immediately before the first migration statement, after the Job has started, so the lease ends no earlier than the deadline. No time is left over: a longer deadline needs a longer lease.
- The hook never renews. The lease ends the login's ability to log in again; it does not end a session already connected. The bound on how long a session runs is the deadline: the pod ends at `activeDeadlineSeconds` and its connection closes with it. Whether the engine's revocation also ends a connected session is not settled here, and the live proof must check it ([ADR 0218](../decisions/0218-the-migration-ddl-credential-is-issued-on-demand-by-openbao-s-database-engine-behind-dynamic-ddl-credential.md)). The migration runs under its advisory lock and is recorded in `schema_migrations`, so a rerun is safe.
- The revoke on exit only drops the login early. The lease ends at 900 seconds whether or not the hook revokes.

## Database side

The login is a member of the owner role `app`, as the DDL role is today ([ADR 0167](../decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md)). PostgreSQL refuses to drop a role that still owns objects, so before its first DDL statement the hook runs `SET ROLE app`, and the objects the migration creates belong to `app`. The login then owns nothing, and OpenBao drops it when the lease ends. The live proof checks that the expired login is gone ([ADR 0218](../decisions/0218-the-migration-ddl-credential-is-issued-on-demand-by-openbao-s-database-engine-behind-dynamic-ddl-credential.md)).

## Sealed or refused

- **Sealed.** A sealed OpenBao answers `503` to the login and to the read, and issues no credential. The hook exits nonzero before any migration statement, so `schema_migrations` is not written. Its message names the cause and the fix: OpenBao is sealed, so unseal it through the static seal ([ADR 0168](../decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)).
- **Refused.** A `403` (permission denied) on the login or the read means the JWT was rejected, the role does not bind this ServiceAccount, or the policy does not allow the path. The hook exits nonzero before any migration statement, and its message names authentication and the fix: check that the Kubernetes auth role binds `<service>-migrate` in this namespace, that the projected token's audience matches the config, and that the policy allows the path. It fails closed.
- **Unreachable or unexpected.** A network error, a timeout, or any other status fails closed with a message that names OpenBao, the status and the fix: check the OpenBao service, its TLS certificate and the network path from the migration's namespace, then rerun the sync. The only retry is the Job's own backoff.
- In each case the migration hook fails the sync and the old pods keep serving ([ADR 0171](../../database-change/decisions/0171-app-migrations-run-before-the-rollout-expand-first-and-contract-after-the-soak.md)). Running applications keep their static DML credential and are not stopped ([ADR 0167](../decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md)).

## Never written

The credential never goes to a Kubernetes Secret, a file, a log or argv. It reaches the migration through process memory only ([ADR 0218](../decisions/0218-the-migration-ddl-credential-is-issued-on-demand-by-openbao-s-database-engine-behind-dynamic-ddl-credential.md)).

## What stays open

The contract does not depend on these. They are the owner's, in #3352 and ADR 0218, and the contract holds whichever way they go:

- who holds the database engine's root login that may create roles, and how it rotates (#3352 choices 1 and 2);
- who owns the engine's configuration (choice 3);
- the scope, one engine for the platform or one per database claim (choice 4);
- who sets the root login's first password and repairs it after a restore (choice 5).

Not in #3352 or ADR 0218, and not yet assigned to an owner: who owns the `<service>-migrate` Kubernetes auth role, its policy and its revoke grant, and the audience of the projected token. Choice 3 or a new ADR decides them. The contract's wire facts above do not change with that owner.

## The contract test

The requester writes the contract test against a stub OpenBao that answers the three calls above, and the provider runs it locally as evidence. The spec `tools/kore/integration/config/migration-ddl-credential-contract.spec.ts` checks only that this page names each fact above. It is not the contract test.
