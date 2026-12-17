---
status: accepted
summary: The drill's read-and-list S3 identity for kore-backups stays in one root-only file on kore-agents and reaches the canary prefix only, a recorded exception to secrets living only in the store.
date: 2026-12-17
last-verified: 2026-12-17
---

# ADR 0299: The drill S3 read identity is a recorded exception to secrets living only in the store

Owner-main approved this on 2026-12-17, by the delegation of the owner; the approval is recorded in the [ticket comment](https://github.com/corekraft/kore/issues/6436#issuecomment-7821766292).

Source: [Wire the weekly-restore-drill dependencies into the built backup-main entry point](https://github.com/corekraft/kore/issues/6436)

Extends: [The drill-only identity is a recorded exception to only public recipients on the box](0294-the-drill-only-identity-is-a-recorded-exception-to-only-public-recipients-on-the-box.md)

## Context

The weekly restore drill on kore-agents reads the newest canary dump from the backup target. It reads with a read-and-list S3 identity. The backup target is the bucket `kore-backups`. Its rules come from [The off-host backup target is a Cloudflare R2 bucket locked for 13 days and expired at 14](0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md).

[Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md) allows an exception only for a key. A recorded exception must name that key. The drill-only identity record names the drill's age key. It does not name this identity. This record names it.

## Decision

- **Rights.** The identity has READ and LIST rights only. It has no write right. It reaches the canary prefix of `kore-backups` only. The first step of the drill proves that a read outside the prefix fails.
- **Where it lives.** The identity sits in one root-only file with mode 0600. The path is the variable `agents_drill_s3_env_path` on kore-agents. The default is `/var/lib/kore-drill/s3-read.env`. The file never enters git, a log, a report or a screen. The drill prints only `credential present: yes` or `credential present: no`.
- **Creation.** The owner creates the identity in the existing account. This adds no account and no cost. The owner step is a request that goes through owner-relay and is read first by owner-main.
- **Rotation.** The owner rotates the identity every year. The owner also rotates it at once after a suspected exposure.
- **End.** The exception ends when the secrets API can hand the identity to kore-agents. This is the same end as the SeaweedFS S3 write identity exception of [Application secrets never enter git, not even encrypted](../../secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md).

## Consequences

- A compromise of kore-agents reads this identity. The identity reaches the canary prefix only.
- The principle [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md) lists this record.
- [AGENTS.md](../../../../AGENTS.md) names this record in its secrets note.
