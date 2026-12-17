---
status: accepted
summary: The age identity that decrypts only the canary database's backups stays on kore-agents, a recorded exception to the box holding only public recipients and to secrets living only in the store.
date: 2026-12-17
last-verified: 2026-12-17
---

# ADR 0294: The drill-only identity is a recorded exception to only public recipients on the box

Accepted by the owner on 2026-12-17, through owner-main.

Source: [`infra/plans/19-capability-tiers.md` § Tier 2 queue](../../../../infra/plans/19-capability-tiers.md#tier-2-queue)

Refines: [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md)

## Context

The weekly restore drill of [Verify a restore every week without a person, with a canary database and a drill-only identity](https://github.com/corekraft/kore/issues/1663) restores the newest canary backup and checks its rows. To read that backup, the drill needs a private key. [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md) says the box holds only public recipients, so no identity sits on it. The same record names the drill as a second age identity on the box, and says it has its own recorded exception.

[Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md) says a secret value does not exist outside the secrets store. It allows an exception only for a key that the store needs before it can serve, and each such key is a recorded exception. The drill key is not such a key. It is not needed for the store to serve, and it would be a plaintext secret on disk. So this record asks for an exception that the principle does not allow today. Accepting this record requires the principle to be widened first, to name this exception class and list this record. That principle change is outside this ticket's files, and it is an open owner decision.

Two other keys already have exceptions: [The OpenBao static seal key is a recorded exception to no plaintext on disk](../../secrets/decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md) and [The k3s on-disk Secrets key is a second recorded exception to no plaintext on disk](../../secrets/decisions/0261-the-k3s-on-disk-secrets-key-is-a-second-recorded-exception-to-no-plaintext-on-disk.md). Neither covers the drill key.

Keeping the drill key in a chart, a Kubernetes Secret or the secrets store would let a workload read it and decrypt a backup. [Backups and Recovery Point Objective](../../../operations/backups.md) says the box holds only public recipients, and the cluster must hold no identity either. So the drill key stays on the one host that runs the weekly step, kore-agents.

The exposure is small. A canary database holds fixed, synthetic rows, so its backups carry no real data. A real-data backup is never encrypted to the drill recipient. The code refuses that case, and the spec that checks it already exists on main.

## Decision

- **One exception, named.** The private key of the drill-only recipient is the third secret allowed on disk in plaintext. It is one file on kore-agents, mode 0600, owned by the drill user. No other secret gains this exception.
- **Where it lives.** The key stays on kore-agents. It is never in git, a chart, a Kubernetes Secret, the secrets store, a log or a report. Only the public recipient leaves the host. It goes to the canary backup's manifest, and the drill reads it from there.
- **How it is made.** A kore-agents operator step generates the key once, with the delivery loop's own tooling. No person's key takes part.
- **Only canary backups.** The drill-only recipient appears on the canary manifest only. No real-data recipient list names it.
- **Rotation.** Rotation means generating a new key and republishing the public recipient.
- **Order.** This record is accepted before the key is generated on disk. The step that generates the key waits for it.
- **Limit.** A compromise of kore-agents reads this key. The key opens canary backups only, which hold fixed synthetic rows. It opens no real-data backup, because no real-data backup names its recipient.
- **Not an application secret.** The drill-only private key is not an application secret, and it does not enter git. [Application secrets never enter git, not even encrypted](../../secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md) governs application secrets and does not cover this key.
- **Recovery credentials stay with the owner.** The owner holds the backup read credential off the box. The owner also holds the dump age identity off the box. Only the owner reads them. These are the recovery credentials of [Application secrets never enter git, not even encrypted](../../secrets/decisions/0292-application-secrets-never-enter-git-not-even-encrypted-they-enter-the-platform-only-through-the-secrets-api-of-the-secrets-product-the-store-keeps-them-encrypted-at-rest.md). The dump age identity is not the drill-only key, which stays on kore-agents as set above.

## Consequences

- The rule that only public recipients sit on the box has one more exception. Any other identity on the box is a violation.
- The principle [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md) does not allow this exception and does not list this record. Widening it is a precondition for accepting this record. Until then, the key stays off disk.
- [AGENTS.md](../../../../AGENTS.md) names this record in its secrets note, beside the two key exceptions above.
- Nothing is generated, and no flag is turned on, by this record. Its only effect is that the step which generates the key may now run once the record is accepted.
- Open for the owner: whether this record is accepted as written. It stays proposed until the owner says so.
