---
status: accepted
summary: The age identity that decrypts only the canary database's backups stays on kore-agents, a recorded exception to the box holding only public recipients and to secrets living only in the store.
date: 2026-12-17
last-verified: 2026-12-17
---

# ADR 0294: The drill-only identity is a recorded exception to only public recipients on the box

Accepted by the owner on 2026-12-17, through owner-main.

owner-main approved (delegated by the owner 2026-12-17)

Source: [`infra/plans/19-capability-tiers.md` § Tier 2 queue](../../../../infra/plans/19-capability-tiers.md#tier-2-queue)

Refines: [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md)

## Context

The weekly restore drill of [Verify a restore every week without a person, with a canary database and a drill-only identity](https://github.com/corekraft/kore/issues/1663) restores the newest canary backup and checks its rows. The drill needs a private key to read that backup. [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md) says the box holds only public recipients. So no identity sits on it. That same record names the drill as a second age identity on the box, and it says the drill has its own recorded exception.

[Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md) says a secret value does not exist outside the secrets store. It allows an exception for a key that a recorded exception names. This record names two such exceptions. The principle lists this record.

Two other keys have exceptions. [The OpenBao static seal key is a recorded exception to no plaintext on disk](../../secrets/decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md) covers the seal key. [The k3s on-disk Secrets key is a second recorded exception to no plaintext on disk](../../secrets/decisions/0261-the-k3s-on-disk-secrets-key-is-a-second-recorded-exception-to-no-plaintext-on-disk.md) covers the k3s key. Neither covers the drill key.

Keeping the drill key in a chart, a Kubernetes Secret or the secrets store would let a workload read it and decrypt a backup. [Backups and Recovery Point Objective](../../../operations/backups.md) says the box holds only public recipients, and the cluster must hold no identity either. So the drill key stays on the one host that runs the weekly step, kore-agents.

The exposure is small. A canary database holds fixed, synthetic rows, so its backups carry no real data. A real-data backup is never encrypted to the drill recipient. The code refuses that case, and the spec that checks it already exists on main.

## Decision

- **Two exceptions, named.** The private key of the drill-only recipient is one secret allowed on disk in plaintext. It is one file on kore-agents, mode 0600, owned by the drill user. The drill S3 read identity below is the other. No other secret gains these exceptions.
- **Where it lives.** The key stays on kore-agents. It is never in git, a chart, a Kubernetes Secret, the secrets store, a log or a report. Only the public recipient leaves the host. It goes to the canary backup's manifest, and the drill reads it from there.
- **Generation.** The kore-agents operator step generates the key once, with the delivery loop's own tooling. No person's key takes part.
- **Only canary backups.** The drill-only recipient appears on the canary manifest only. No real-data recipient list names it.
- **Rotation.** Rotation means generating a new key and republishing the public recipient.
- **Order.** The owner accepted this record on 2026-12-17. The step that generates the key runs after that acceptance.
- **Limit.** A compromise of kore-agents reads this key. The key opens canary backups only, which hold fixed synthetic rows. It opens no real-data backup, because no real-data backup names its recipient.
- **Not an application secret.** The drill-only private key is not an application secret, and it does not enter git. [Application secrets never enter git, not even encrypted](../../secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md) governs application secrets and does not cover this key.
- **Recovery credentials stay with the owner.** The owner holds the backup read credential off the box. The owner also holds the dump age identity off the box. Only the owner reads them. These are the recovery credentials of [Application secrets never enter git, not even encrypted](../../secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md). The dump age identity is not the drill-only key, which stays on kore-agents as set above.

### Drill S3 read identity

- **What it is.** A read-and-list identity for the bucket `kore-backups`. The weekly drill uses it to read the canary dump. The identity is in the existing account.
- **Backup target.** The bucket is the backup target of [The off-host backup target is a Cloudflare R2 bucket locked for 13 days and expired at 14](0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md).
- **Exception.** This identity is an exception under the principle [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md).
- **Rights.** The identity has READ and LIST rights only. It has no write right. It reaches the canary prefix of `kore-backups` only. The first step of the drill proves that a read outside the prefix fails.
- **Where it lives.** It sits in one root-only file with mode 0600. The path is the variable `agents_drill_s3_env_path` on kore-agents. The default is `/var/lib/kore-drill/s3-read.env`. The file never enters git, a log, a report or a screen. The drill prints only `credential present: yes` or `credential present: no`.
- **Creation.** The owner creates the identity in the existing account. This adds no account and no cost. The owner hands-on page lists the step. The owner-main reads that page first.
- **Rotation.** The owner rotates the identity every year. The owner also rotates it at once after a suspected exposure.
- **End.** The exception ends when the secrets API can hand the identity to kore-agents. This is the same end as the SeaweedFS S3 write identity exception of [Application secrets never enter git, not even encrypted](../../secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md).

## Consequences

- The rule that only public recipients sit on the box has one more exception. Any other identity on the box is a violation.
- The principle [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md) names this exception class and lists this record.
- [AGENTS.md](../../../../AGENTS.md) names this record among its four recorded exceptions in its secrets note.
- This record generates nothing, and it turns on no flag. Its only effect is that the step that generates the key and the step that creates the S3 read identity may run.
