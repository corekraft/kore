---
status: proposed
summary: The macOS login keychain holds two workstation secrets, the sops age identity for the environment and the local reference API token. It is a stop-gap recorded exception to "secrets live only in the secrets store". The exception ends when the store holds these values, and the flag keychain-secret-read starts it.
date: 2026-12-17
last-verified: 2026-12-17
---

# ADR 0292: The macOS keychain holds workstation secrets until the secrets store takes them

Source: [Capability request (Secrets): move the workstation age identity and local API token into the keychain](https://github.com/corekraft/kore/issues/5706).
It answers the review finding on [feat(kore): add the keychain read helper behind keychain-secret-read](https://github.com/corekraft/kore/pull/6315).

Refines: the rule "Secrets live only in the secrets store" in [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md).

## Status

Proposed on 2026-12-17. The owner accepts this record later.

## Context

Two workstation secrets sit on the owner's Mac as plaintext files today:

- The sops age identity for each environment, which decrypts the encrypted secrets in the repository.
- The local reference API token, which the local cluster's secret carries.

The rule "Secrets live only in the secrets store" says that a secret value does not exist outside the store, on workstations too. It lists only two exceptions: the OpenBao seal key and the k3s Secrets key. No recorded exception covers these two values, so the rule and the workstation disagree.

The keychain is a better home than a plaintext file. The helper reads an item with the macOS `security` tool and passes the age identity to one `sops` process. Neither value is written to disk.

The keychain is not the store. The store does not yet hold these values, so the helper cannot read them from the store yet.

## Decision

- **A stop-gap exception, named.** The two items are an exception to the rule "Secrets live only in the secrets store" while the store does not hold them:
  - `kore.sops-age.<environment>`, the sops age identity for an environment.
  - `kore.local.reference-api-token`, the local reference API token.
  Both use the keychain account `kore`.
- **The exception ends when the store holds the values.** When the secrets store serves these two values, the reader reads from the store, the keychain items are removed, and this exception is withdrawn.
- **The flag starts it.** The flag `keychain-secret-read` turns the keychain reader on. It is off in every overlay. Until an owner turns it on, the file path stays the default and this exception does not apply.
- **No file copies.** The reader passes each value to one process through stdin or that process's environment. No copy of either value is written to a file in the repository or in the home directory.
- **Rotation refuses while the flag is on.** With the flag on, `kore secrets sync --rotate` refuses with a named error. The keychain item is not written by rotation yet.
- **Not in scope.** The k3s Secrets key, the OpenBao seal key and the mkcert CA key are not covered by this record.

## Consequences

- The rule "Secrets live only in the secrets store" has one stop-gap exception in the workstation domain while the flag is on. The principle file lists it once the owner accepts this record. This record does not edit that principle file.
- The secrets charter names the stop gap once a later change adds the line to it.
- This record changes no code. The flag is catalogued and off in every overlay.
- Open for the owner: the date the store takes these values, and the step that removes the keychain items.
