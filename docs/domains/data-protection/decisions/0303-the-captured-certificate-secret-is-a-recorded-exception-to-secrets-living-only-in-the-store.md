---
status: accepted
summary: The captured copy of the certificate Secret is one age-encrypted object in the off-box backup bucket of its environment, readable only by the owner, a recorded exception to secrets living only in the store until the secrets API is live on prod.
date: 2026-12-17
last-verified: 2026-12-17
---

# The captured certificate Secret is a recorded exception to secrets living only in the store

Source: [Decision: Which store and restore path keep the wildcard certificates through a wipe, with no new order?](https://github.com/corekraft/kore/issues/6264#issuecomment-7821786529). Owner-main decided the dated note of 2026-12-17, under the delegation of the owner. The code that the note sets is in [Add kore secrets certificate capture with a dry run, behind a flag that is off](https://github.com/corekraft/kore/issues/6304).

Refines: [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). The principle allows a key only when a recorded exception names it. This record is that exception.

Status: accepted.

owner-main approved (delegated by the owner 2026-12-17).

## Context

A certificate Secret holds the key and the chain of a wildcard certificate for Name serving. A wipe removes that Secret. Restoring it without a new order needs a copy of it outside the store.

The principle [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md) says a secret value does not exist outside the store, in plaintext or encrypted. The copy is outside the store until the store can serve it. So this record names the copy as an exception. It says where the copy is, who can read it and how it rotates, as the principle requires.

[Application secrets never enter git, not even encrypted](../../secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md) keeps git free of application secrets. The copy stays out of git, so that rule holds.

## Decision

- **One exception, named.** The captured certificate Secret holds the key and the chain. It is a recorded exception to the rule that a secret value lives only in the secrets store. No other secret gains this exception.
- **Where the copy lives.** The copy is an object under a prefix for each environment. It sits in the off-box backup bucket of its environment: `kore-backups` for prod. For nonprod, a required later change adds `kore-backups-nonprod`. Until then, the nonprod environment file names `kore-backups`.
- The capture code names that prefix with the constant `CERTIFICATE_CAPTURE_PREFIX`. The bucket is the one that [The off-host backup target is a Cloudflare R2 bucket locked for 13 days and expired at 14](0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md) names. The copy is age ciphertext to the backup recipients of the owner only.
- **Who can read it.** The reader is the recovery identity of the owner, at restore only. No agent and no cluster identity can decrypt the copy. No file of it goes into git, not even sealed.
- **How it rotates.** Each certificate issue or renewal writes a new copy. The old copy expires by the retention of the bucket.
- **The restore proof.** The canary drill on nonprod proves the restore. It never uses the prod key.
- **When it ends.** When the secrets API is live on prod. Then the key moves into the store. The copy then becomes a normal backup of that store.
- **What the capture never does.** The capture never prints the key. It never writes the key to a log. It never keeps the key on local disk beyond the pipe. It never keeps the ACME account key Secret.

## Consequences

- The principle [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md) and [AGENTS.md](../../../../AGENTS.md) name this record as an exception.
- Git holds no copy of the certificate Secret, encrypted or not.
- The record changes no code and turns on no flag. The ticket sets the capture code.

## Refinement, 2026-12-24: the capture flag waits for three conditions

The owner answered the bucket question on 2026-12-24. Nonprod gets its own bucket, `kore-backups-nonprod`, through a required later change. A nonprod certificate copy will end at 3 days once that bucket is on main. A prod copy stays in `kore-backups` and ends at 14 days.

The capture flag stays off on kore-nonprod and kore-prod. It stays off until a restore proves that a copy is ours. It stays off until ticket [Certificate capture takes its write key from an allowed source, not from a file in git](https://github.com/corekraft/kore/issues/8989) is on main.

[Add the certificate restore step from the off-box backup behind a flag that is off](https://github.com/corekraft/kore/issues/6306) must also solve the end of each copy. The flag goes on only after that. A copy that ends before the next copy comes is no backup.

The conditions are in [The backup write key is a recorded exception to secrets living only in the store](0397-the-backup-write-key-is-a-recorded-exception-to-secrets-living-only-in-the-store.md).
