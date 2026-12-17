---
status: proposed
summary: The captured copy of the certificate Secret is one age-encrypted object in the existing off-box backup bucket, readable only by the owner, a recorded exception to secrets living only in the store until the secrets API is live on prod.
date: 2026-12-17
last-verified: 2026-12-17
---

# The captured certificate Secret is a recorded exception to secrets living only in the store

Source: [Decision: Which store and restore path keep the wildcard certificates through a wipe, with no new order?](https://github.com/corekraft/kore/issues/6264#issuecomment-7821786529). Owner-main decided the dated note of 2026-12-17, under the delegation of the owner. The code that the note sets is in [Add kore secrets certificate capture with a dry run, behind a flag that is off](https://github.com/corekraft/kore/issues/6304).

Refines: [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). The principle allows a key only when a recorded exception names it. This record is that exception.

Status: proposed. Owner-main must accept this record.

## Context

A certificate Secret holds the key and the chain of a wildcard certificate for Name serving. A wipe removes that Secret. Restoring it without a new order needs a copy of it outside the store.

The principle [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md) says a secret value does not exist outside the store, in plaintext or encrypted. The copy is outside the store until the store can serve it. So this record names the copy as an exception. It says where the copy is, who can read it and how it rotates, as the principle requires.

[Application secrets never enter git, not even encrypted](../../secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md) keeps git free of application secrets. The copy stays out of git, so that rule holds.

## Decision

- **One exception, named.** The captured certificate Secret holds the key and the chain. It is a recorded exception to the rule that a secret value lives only in the secrets store. No other secret gains this exception.
- **Where the copy lives.** The copy is one object in the existing off-box backup bucket `kore-backups`, under its own prefix for each environment. The capture code names that prefix with the constant `CERTIFICATE_CAPTURE_PREFIX`. The bucket is the one that [The off-host backup target is a Cloudflare R2 bucket locked for 13 days and expired at 14](0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md) names.
- **Who can read it.** The owner only. The owner reads the copy with the owner recovery identity, which the owner keeps off the box. The copy is age ciphertext to the existing backup dump recipients. No new holder and no new identity exist for it. No file of it goes into git, not even sealed.
- **How it rotates.** The capture command runs again after each certificate renewal. The owner rotates the recipients every year and after a suspected exposure.
- **When it ends.** The secrets API goes live on prod. Then the key moves into the store. The copy then becomes a normal backup of that store.
- **What the capture never does.** The capture never prints the key. It never writes the key to a log. It never keeps the key on local disk beyond the pipe. It never keeps the ACME account key Secret.

## Consequences

- The principle [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md) and [AGENTS.md](../../../../AGENTS.md) name this record as an exception.
- Git holds no copy of the certificate Secret, encrypted or not.
- The record changes no code and turns on no flag. The ticket sets the capture code.
