---
status: accepted
summary: A suborg API token is kept at one path under a reserved prefix, read by the secret reader of its suborg, and written under a request ID, with write-login rights that a later stack change grants.
date: 2026-12-27
last-verified: 2026-12-27
---

# ADR 0436: The suborg API token path, reserved prefix, readers, request ID rule and write-login rights

Source: [Product Lanes Plan](../../../../infra/plans/18-product-lanes.md), row Secrets, "OpenBao per suborg", and issue [Keep an API token for each suborg in the suborg OpenBao store](https://github.com/corekraft/kore/issues/5229).

Refines: [Suborg secrets live in their own KV mount kore-suborgs, and the live proof reads <name>/proof in it](0390-suborg-secrets-live-in-their-own-kv-mount-kore-suborgs-and-the-live-proof-reads-name-proof-in-it.md), which fixes the mount. This record fixes what the API token path holds on it.

## Context

A suborg API token is one value that a suborg keeps in its OpenBao store, so that a consumer of the suborg can use it. The token must be written again without losing the value that is already held, and a repeated send must not write twice. Rotation must roll each consumer of the token to the same version. The write login that does this must hold only the rights it needs.

## Decision

- **Path.** A token is kept on the mount `kore-suborgs` at `<suborg>/kore-api-tokens/<name>`. Its value is the key `value`. Its request ID is the key `request-<id>`, written in the same write as the value.
- **Readers.** The secret reader of the suborg reads the token value, as it reads each path of that suborg. That reader is the `kore-secret-reader` ServiceAccount in the namespace named for the suborg, and its policy gives `read` on `data/` below that namespace only. No reader of another suborg reads the token value.
- **Reserved prefix.** The store refuses a suborg name that starts with `kore-`. A writer must refuse it too. A service name that starts with `kore-` is refused by the secrets API. The service name `kore-api-tokens` is therefore reserved for tokens.
- **Store reads.** With its own OpenBao login (the token that the store is given), the store makes two reads of a token. This is not the list of readers; that is the point Readers above. The store reads the key names of a token through the `subkeys/` route, which gives the current version and the key names with no value. It lists the tokens of a suborg through the `metadata/` route. The reader policy grants neither right on the token path today, so the list of tokens needs a read right on `metadata/` that the reader policy does not give.
- **Request ID rule.** A request ID is a lower-case UUID in one fixed form. It is checked before any store call. A write at an expected version is one check-and-set write of the value and the request key. If the current version holds the request key and its number is the expected version plus one, the write resumes and writes nothing. A repeated request ID with another value also writes nothing, and its log line says that the run wrote nothing and that the version of this request ID stands. If the newest version of a token was deleted or destroyed, the write is refused with its own text. That text names the restore of a deleted version, and the new name for a version that does not come back after the restore. In every other refused case, the write is refused with the text that a newer version exists. Any other error keeps its own message, with the token value removed.
- **Write-login rights.** The write login reads `subkeys/` on token paths to keep and rotate a token, and it reads `metadata/` to find a token and to tell a deleted token from one that was never kept. It writes the `data/` path of the token, reads no `data/` path and writes no `metadata/` path. These rights are a rule for a later stack change. No test of them exists yet.

## Why

The key names and the version are enough to decide a resume, so the value never has to be read back. A request key written in the same check-and-set write as the value makes a repeated send safe, because the server accepts one write per version. The reserved prefix keeps a suborg or a service from taking the token path. Narrow rights keep a write login from reading values or changing metadata.

## Consequences

- No OpenTofu stack and no chart change in this record. The write-login rights wait for a later stack change.
- The flag `suborg-api-token-store` is off in each overlay that names it: local, managed-example and vps. The catalog does not apply it to nonprod or prod. A writer must refuse every call while the flag is off, until its live proof is recorded.
- Rotation rolls each consumer through a callback. No consumer is wired to a real rollout yet.
- The integration check against the pinned OpenBao image covers the key names, the request key, and the real server's refusal. It uses a root token, so it does not cover the write-login rights.
