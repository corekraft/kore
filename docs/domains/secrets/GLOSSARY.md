---
status: active
summary: The terms Secrets uses in its own sense, from the platform store, the source namespace and SOPS documents to the token source, the rotation marker, OpenBao, the static seal key, recovery shares, the suborg store and the service path; shared terms link to the context map.
last-verified: 2026-11-29
---

# Secrets glossary

The terms this domain defines. A term every domain uses with one meaning is a
shared term in the [context map](../context-map.md#shared-terms). From it this
domain uses the flag terms (feature flag, flag manifest, proof run), the
delivery loop's safety pattern and outcome, and the app model's service,
suborg and suborg namespace. No term here is listed under the context map's
[Terms with two meanings](../terms-with-two-meanings.md).

**Migration credential** and **Runtime credential**, the DDL and DML roles of a
database, are Database change safety's
([its glossary](../database-change/GLOSSARY.md)). The **Recovery recipient**
of a backup is Data protection and recovery's
([its glossary](../data-protection/GLOSSARY.md)). Terms marked _proposed_ rest
on an ADR that is still `proposed` (#2588).

**Platform store**:
The ClusterSecretStore named `platform-secrets` that every application's
`ExternalSecret` names. Its implementation differs per environment; its name
does not, so a workload never learns the backend ([Deliver secrets through External Secrets from encrypted sources](decisions/0009-encrypted-secrets-through-external-secrets.md)).
_Avoid_: Secret backend, vault

**Source namespace**:
The protected namespace a store reads Secret values from:
`kore-secret-source` for the platform store in local. It is the one place the
**Plaintext audit** accepts an Opaque Secret that no `ExternalSecret` owns
([Deliver secrets through External Secrets from encrypted sources](decisions/0009-encrypted-secrets-through-external-secrets.md)).
_Avoid_: Secrets namespace, staging namespace

**SOPS document**:
A `*.enc.yaml` file under `infra/environments/<environment>/secrets/`, its
`data` and `stringData` encrypted by SOPS to the age recipients `.sops.yaml`
names for that environment. It is the only form in which a secret value sits
in git ([Deliver secrets through External Secrets from encrypted sources](decisions/0009-encrypted-secrets-through-external-secrets.md)).
_Avoid_: Encrypted secret file, sealed secret

**Token source**:
The Secret in the **Source namespace** that holds the reference API token. It
is created only when absent and replaced only by an explicit rotation, so the
cluster's token, not a checkout's, is the truth ([One owner for the token source; rotation rolls consumers](decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md)).
_Avoid_: Token file, local token

**Rotation**:
Replacing a source's value on purpose: `kore secrets sync --rotate --yes` for
the **Token source**, or a changed **SOPS document** for a Cloudflare token.
It is explicit and never scheduled today ([One owner for the token source; rotation rolls consumers](decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md)).
_Avoid_: Refresh, resync

**Rotation marker**:
The value that makes a consumer roll after a **Rotation**: the source's
`platform.kore.dev/rotation-id`, or a token Secret's
`platform.kore.dev/document-sha256`, digested to 16 hex characters and set as
the pod template's `platform.kore.dev/secret-version`. It is read from
annotations only, never from Secret data ([One owner for the token source; rotation rolls consumers](decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md)).
_Avoid_: Restart annotation, checksum annotation

**Plaintext audit**:
The `KoreSecrets` Gatekeeper constraint in `dryrun`: it reports a literal value
in a credential-named environment variable and an Opaque Secret no
`ExternalSecret` owns, and admits everything ([Gatekeeper policy families ship in audit mode, tested with gator](../policy/decisions/0017-gatekeeper-policy-families-audit-first.md)).
_Avoid_: Secret scan, secret policy

**OpenBao** _(proposed)_:
The MPL-2.0 secret manager with the Vault API that holds application secret
values on vps behind the **Platform store** contract. It runs as one standalone
replica with Raft storage, behind `openbao` ([Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md)).
_Avoid_: Vault

**Static seal key** _(proposed)_:
The 32-byte key that lets vps **OpenBao** unseal itself after a restart. It is
a root-only file on the node's root filesystem, never on the k3s data volume,
and one of the recorded exceptions to no plaintext on disk ([The OpenBao static seal key is a recorded exception to no plaintext on disk](decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)). The principle [Secrets live only in the secrets store](../../principles/platform/secrets-live-in-the-store.md) lists them all.
_Avoid_: Unseal key, master key

**Recovery shares** _(proposed)_:
The recovery keys **OpenBao** issues at its first start. The owner holds them
off the box; they are never on the node or in the repository ([The OpenBao static seal key is a recorded exception to no plaintext on disk](decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)).
_Avoid_: Unseal shares, Shamir keys

**Suborg store** _(proposed)_:
A suborg's own ClusterSecretStore, `suborg-<name>`, limited to the suborg's
namespace. Today it reads the **Suborg source namespace**; later it reads the
suborg's OpenBao path behind the same name ([a suborg's secret store reads its own kore-suborg source namespace, and suborg names are capped at 51 characters while it is on](decisions/0183-a-suborg-s-secret-store-reads-its-own-kore-suborg-source-namespace-and-suborg-names-are-capped-at-51-characters-while-it-is-on.md), [Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md)).
_Avoid_: Tenant store, per-namespace store

**Suborg source namespace** _(proposed)_:
The **Source namespace** of one **Suborg store**, `kore-suborg-<name>`,
composed with the suborg while `suborg-secret-store` is on. It is why a suborg
name is capped at 51 characters while the flag is on ([a suborg's secret store reads its own kore-suborg source namespace, and suborg names are capped at 51 characters while it is on](decisions/0183-a-suborg-s-secret-store-reads-its-own-kore-suborg-source-namespace-and-suborg-names-are-capped-at-51-characters-while-it-is-on.md)).
_Avoid_: Suborg secrets namespace

**Service path** _(proposed)_:
The location `<suborg>/<service>` of one service's secret values in the store.
The service's `ExternalSecret` reads only that path, and the plaintext audit
flags one that reads another. It is a guard, not a boundary: sibling services
share a namespace and trust each other ([Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md)).
_Avoid_: Secret key prefix

**Dynamic credential** _(proposed)_:
A database credential **OpenBao** issues on demand for minutes, planned for
the migration role only, so no long-lived DDL password sits in the application
namespace ([Application secrets come from OpenBao behind the platform-secrets contract, one path per suborg](decisions/0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md), #1605).
_Avoid_: Temporary password, lease
