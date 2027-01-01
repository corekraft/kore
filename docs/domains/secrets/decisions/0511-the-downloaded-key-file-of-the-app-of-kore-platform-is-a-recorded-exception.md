---
status: proposed
summary: The downloaded key file of the App of kore-platform stays on the owner's workstation. It ends with the sitting.
date: 2027-01-01
last-verified: 2027-01-01
---

# ADR 0511: the downloaded key file of the App of kore-platform is a recorded exception

Status: proposed. This record follows the section "The downloaded file" of [ADR 0362](../../agent-runtime/decisions/0362-the-github-app-private-key-of-agent-runtime-is-a-recorded-exception-to-secrets-living-only-in-the-store.md).

## Context

GitHub gives the private key of the App of kore-platform only as a file. No store holds that file before the sitting. The value goes from the file into the secrets store in the sitting. Record 0512 sets the place of the value.

## Decision

The key file sits on the owner's workstation only. It lives no longer than the sitting.

The owner saves the file in a folder that no sync service or backup service reads.

The owner, each program of the owner's account and an administrator of the workstation can read the file. No agent opens, copies or prints the file. No person makes a backup copy.

The owner deletes the file only after the consumer in the cluster gives the public key fingerprint and the App id. Both must equal the App page. If that check fails, the owner deletes the key on GitHub and the file in the same sitting.

When the owner stops the work, the owner deletes the file too.

The store keeps the value after the owner deletes the file. Every version stays in the store until a gated delete removes it. The store backups hold the value too.

## Consequences

Each recovery of a lost key creates a new key on GitHub. No keychain copy exists, so the keychain rule of ADR 0297 does not apply.

## Way back

The owner deletes the key on GitHub and uninstalls the App. Only a gated delete removes the value from the store.
