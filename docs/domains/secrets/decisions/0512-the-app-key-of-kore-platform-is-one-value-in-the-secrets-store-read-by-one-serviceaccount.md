---
status: accepted
summary: The App key of kore-platform is one value at a platform path. One ServiceAccount reads it. The owner writes it through a platform table.
date: 2027-01-01
last-verified: 2027-01-01
---

# ADR 0512: the App key of kore-platform is one value in the secrets store, read by one ServiceAccount

Refines: [The secrets API verifies a Keycloak token and logs in to OpenBao per suborg with its own identity](0432-the-secrets-api-verifies-a-keycloak-token-and-logs-in-to-openbao-per-suborg-with-its-own-identity.md). It adds a platform table, a platform route on the mount secret, and a role that no suborg holds.

Owner-main decided the five points on 2027-01-01. This record holds them.

## Context

The App key of kore-platform is one value. The owner writes it through the secrets API. One ServiceAccount reads it. The value must sit outside every suborg path, so that no suborg token can read or replace it.

## Decision

### Point 1: the path

The value sits at `secret/data/kore-platform/app-key`, on the mount `secret`. The stack [openbao-vault](../../../../infra/tofu/stacks/openbao-vault/main.tf) creates that mount. The record makes no new mount `platform`.

No policy on main reads this path. The other policies name `kore-workers` and `kore-signin-test` only. No policy may hold a wildcard above this path. Review refuses such a policy.

### Point 2: the reader

The OpenBao role `kore-platform-key-reader` binds to the ServiceAccount `kore-platform-key-reader` in the namespace `kore-platform-key`. The pass job runs as this ServiceAccount. Nothing else runs in that namespace. The reader reads the version that its configuration names. The old version stays in the store. No automatic delete of versions on this path may remove the version in use.

The value is not copied into a Kubernetes Secret. The token has the audience `openbao`. It lives 60 seconds. It has no default policy.

The token limits follow the stack credential-provider. Its read scope does not carry over. The policy gives `read` on `secret/data/kore-platform/app-key` and on no other path. It gives no list right and no metadata right.

Identity-lead confirms this point in writing before the first pull request.

### Point 3: the writer

The writer has two parts. This record names both.

The caller is the owner. The owner signs in with a person's sign-in, in the Keycloak group `platform-secret-writers`. Only the owner is in that group. No suborg token can hold it.

The store login of the secrets API is a separate role, `kore-platform-app-key-writer`. It has `create` and `update` on `secret/data/kore-platform/app-key`. It has no `read`, no `list` and no `delete`. No suborg policy contains this role. The login pattern follows [The secrets API verifies a Keycloak token and logs in to OpenBao per suborg with its own identity](../../secrets/decisions/0432-the-secrets-api-verifies-a-keycloak-token-and-logs-in-to-openbao-per-suborg-with-its-own-identity.md), step 3.

Each write names the version it replaces. The route sends the check-and-set value of the store, with 0 for the first write. The route refuses a write that names no version.

### Point 4: the route and its flag

The route sits behind a flag. The flag is off in every environment. It turns on only for a sitting of the owner.

The route uses the first-value gate of the suborg route. Without the three facts, the route refuses. The route follows [The secrets API verifies a Keycloak token and logs in to OpenBao per suborg with its own identity](../../secrets/decisions/0432-the-secrets-api-verifies-a-keycloak-token-and-logs-in-to-openbao-per-suborg-with-its-own-identity.md).

No answer and no log line holds a value.

### Point 5: the tests

OpenBao must refuse these requests:

- the other ServiceAccount
- the other namespace
- the reader on a write
- the reader on each other path
- the store login of the writer on a read

The API must refuse these requests:

- a suborg token, also a token with the write role
- a caller without the platform role
- each request while the flag is off
- a platform client without the group, a platform group without the client, and a suborg writer, each refused
- a write that names no version

The proof has three parts. Owner-main gives the GO for each live run.

1. The store part runs before the facts exist, in the throwaway OpenBao of the proof run on kore-local.
   The login of the writer role writes a made-up value straight to `secret/data/kore-platform/app-key`, and the reader reads it back.
   The proof shows each OpenBao refusal of this point.
   No real value enters the throwaway OpenBao.
2. The API part runs before the facts exist.
   The flag is on in that run only.
   The platform route refuses a made-up value for the App key with 409.
   It refuses so even with the setting that allows made-up values.
   The name does not start with `made-up-`.

   The proof shows each API refusal of this point.
   A spec with a test port shows the good write, with the three facts given.
   The server configuration never reaches that test port.
3. The full write through the API runs on kore-local with a made-up value.
   Run it only after the three facts exist there.
   Then the gate opens by its own rule.
   The rule needs no exception.

Step 6 of the API gate does not apply to the store part. The rule comes from [The secrets API verifies a Keycloak token and logs in to OpenBao per suborg with its own identity](../../secrets/decisions/0432-the-secrets-api-verifies-a-keycloak-token-and-logs-in-to-openbao-per-suborg-with-its-own-identity.md).

### The platform write table (owner-main's decision of 2027-01-01, 18:15Z)

Identity-lead owns the group and the client, in a pull request of its own. Identity-lead confirms them in writing before that pull request.

- A row of the platform table needs the group and the client together.
- The group is `platform-secret-writers`. Only the owner is in it. The group is not `platform-operators`, because other products receive rights through that group.
- The group mapper sets `fullPath` to false. So the token carries the bare group name, `platform-secret-writers`.
- The client is one client for the script of the sitting. It serves a person's sign-in only. It has no service account. Its audience is the secrets API.
- The platform route reads only the platform table. The suborg routes read only the suborg table. So a suborg token gets no platform right, and the platform row gives no suborg right.
- The owner joins the group only in the sitting.

## Limits of the downloaded key file

The rules follow [the downloaded key file of the App of kore-platform is a recorded exception](0511-the-downloaded-key-file-of-the-app-of-kore-platform-is-a-recorded-exception.md), which comes first. That record models [The GitHub App private key of agent-runtime is a recorded exception to secrets living only in the store](../../agent-runtime/decisions/0362-the-github-app-private-key-of-agent-runtime-is-a-recorded-exception-to-secrets-living-only-in-the-store.md), section "The downloaded file".

- The file sits on the owner's workstation only.
- The owner saves it in a folder that no sync or backup service reads.
- The owner, each program of the owner's account and an administrator of the workstation can read the file.
- No agent opens, copies or prints the file. No person makes a backup copy.
- The owner deletes the file only after the consumer in the cluster gives the public key fingerprint and the App id. Both must equal the App page. If that check fails, the owner deletes the key on GitHub and the file in the same sitting.
- When the owner stops the work, the owner deletes the file.
- The store keeps the value after the owner deletes the file. Every version stays in the store until a gated delete removes it. The store backups hold the value too.

## Way back

1. The flag is off by default. While it is off, the route refuses each request.
2. Revert the pull requests in reverse order: the route, then the store policy and roles, then this record.
   Each revert is a `git revert`.
3. A revert does not remove the value from the store. To remove the value, the owner uses the gated delete route once its gate allows it. Or the owner revokes the App key on GitHub and writes a new version.
4. Only a new record removes this record. Removing this record does not remove the value.

## Pull requests, in order

1. This record. Owner-main reads its exact head before the merge.
2. The group and the client of the platform table, in identity-lead's pull request, flag off. Owner-main reads its head before its OK.
3. The store policy and roles, in the stack `openbao-vault`.
   They hold the policy for the one path, the reader role `kore-platform-key-reader` and the writer login role `kore-platform-app-key-writer`.
   No wildcard. Identity-lead confirms points 2 and 3 before this head. Owner-main reads the head before its OK.
4. The API route, behind a flag that is off in every environment.
   It uses the first-value gate, the platform row of the API table and the refusals of point 5.
   Owner-main reads the head before its OK.

Each head goes to owner-main for its OK.

## Open items

- **First-value gate.** Layer 3 of the gate is not built. The gate checks the SHA-256 of the drill value against the store. Until [the first-value gate ticket](https://github.com/corekraft/kore/issues/9464) closes, the route refuses every real value.
- The record [the downloaded key file of the App of kore-platform is a recorded exception](0511-the-downloaded-key-file-of-the-app-of-kore-platform-is-a-recorded-exception.md) merges before this record. The rules above then have a record to follow.
- **Owner's sign-in.** Identity-lead confirms the group and the client in writing before its pull request.
- **Namespace and pass job.** Nothing on main names the namespace `kore-platform-key` or the pass job. Identity-lead confirms both before the second pull request.
