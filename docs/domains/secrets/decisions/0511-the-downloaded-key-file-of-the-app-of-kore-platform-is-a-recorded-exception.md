---
status: accepted
summary: The downloaded key file of the App of kore-platform stays on the owner's workstation. It ends with the sitting.
date: 2027-01-01
last-verified: 2027-01-01
---

# ADR 0511: the downloaded key file of the App of kore-platform is a recorded exception

Refines: [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md).

This record follows the section "The downloaded file". That section is in [The GitHub App private key of agent-runtime is a recorded exception to secrets living only in the store](../../agent-runtime/decisions/0362-the-github-app-private-key-of-agent-runtime-is-a-recorded-exception-to-secrets-living-only-in-the-store.md).

## Context

GitHub gives the private key of the App of kore-platform only as a file. No store holds that file before the sitting. The value goes from the file into the secrets store in the sitting. The record [the App key of kore-platform is one value in the secrets store, read by one ServiceAccount](0512-the-app-key-of-kore-platform-is-one-value-in-the-secrets-store-read-by-one-serviceaccount.md) sets the place of the value.

## Decision

The key file sits on the owner's workstation only. It lives no longer than the sitting.

The owner saves the file in a folder that no sync service or backup service reads.

The owner, each program of the owner's account and an administrator of the workstation can read the file. No agent opens, copies or prints the file. No person makes a backup copy.

The owner deletes the file only after the consumer in the cluster gives the public key fingerprint and the App id. Both must equal the App page. If that check fails, the owner deletes the key on GitHub and the file in the same sitting.

When the owner stops the work, the owner deletes the file too.

The store keeps the value after the owner deletes the file. Every version stays in the store until a gated delete removes it. The store backups hold the value too.

## Rotate

The key is at most 90 days old. The 90 days count from the creation of the key on GitHub. This limit is not the limit of the file. The file lives only until the end of its sitting.

Each rotation is a sitting. It needs a GO of owner-main. The secrets product holds the due date on its ticket and asks at day 75.

The consumer reads the version whose number its configuration names. The number is not a secret. The read policy of the one path already permits it. The store gets no rollback.

Steps, in this order:

1. The owner makes a new key on GitHub and downloads its file. The file has the same limits as the first file.
2. The owner writes the value as a new version through the platform route. The write names the version that it replaces.
3. The consumer reads the new version by its number. It shows the public key fingerprint and the App id. Both must equal the App page for the new key. The configuration still names the old version.
4. Only when step 3 passes, the number in the configuration changes to the new version. Then the owner deletes the old key on GitHub. Then the owner deletes the new file.
5. If step 3 fails, the number stays at the old version, so the old key stays in use. The owner deletes the new key on GitHub and its file. No person or agent reads a value.

After a leak, the owner deletes the leaked key on GitHub at once. Then the owner does steps 1 to 3. The number changes only after step 3 is good. The owner deletes the new file too.

GitHub refuses a key that the owner deleted. Every version stays in the store until a gated delete. No automatic delete of versions may remove the version in use.

## Consequences

Each recovery of a lost key creates a new key on GitHub. No keychain copy exists, so the keychain rule of [The macOS keychain holds workstation secrets until the secrets store takes them](0297-the-macos-keychain-holds-workstation-secrets-until-the-secrets-store-takes-them.md) does not apply.

## Way back

The owner deletes the key on GitHub and uninstalls the App. Only a gated delete removes the value from the store.
