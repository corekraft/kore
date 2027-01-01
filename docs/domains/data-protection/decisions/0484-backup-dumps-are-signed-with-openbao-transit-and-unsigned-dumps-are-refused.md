---
status: proposed
summary: Each backup dump signature is written with OpenBao transit, a restore and a drill refuse a dump with no valid signature, and all of it stays behind database-backups until a signing key list exists.
date: 2026-12-31
last-verified: 2026-12-31
---

# ADR 0484: Backup dumps are signed with OpenBao transit, and a restore refuses a dump with no valid signature

Refines [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](https://github.com/corekraft/kore/blob/main/docs/domains/data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md), which set the backup and restore path that this record adds a signature to.

## Context

A backup manifest names the digest and size of each dump, but nothing in the manifest proves who wrote it. A restore cannot tell a dump that the backup job wrote from one that was changed or planted, so this record adds a signature that a restore must verify.

## Decision

- **Signing.** The backup job signs each dump with OpenBao transit, using an ECDSA P-256 key, and the signature covers the manifest. Reason: the signing key stays inside OpenBao, and a signed manifest binds the digest and size of every object it names.
- **Restore and drill.** A restore refuses a dump with no valid signature, and the drill refuses it too. Reason: a restore or a drill that accepts an unsigned dump would load data that no signing key has vouched for.
- **Prune.** A prune counts a set as good only when its manifest and its signature are present. A snapshot counts as full with its manifest alone. Reason: a set without its signature cannot prove that it is a backup, and a snapshot is a single object that its manifest names.
- **Empty key list.** An empty signing key list refuses every restore and every drill. The key list is empty today, and the [A backup signing public key per environment](https://github.com/corekraft/kore/issues/9862) must fill it first. Reason: without a key no signature can be checked, so refusing is the only safe answer until the ticket puts a key in the list.
- **Flag.** All of this sits behind `database-backups`, which is false in all five environments. Reason: the signed path is new, so it stays dark until its key list and its proof exist.
- **Flag off.** With the flag off, the path does what main does. The check that refuses a restore from the target is `tools/kore/src/cluster/restore-target-checks.ts:48`, and its test is `tools/kore/src/cluster/restore-target-checks.spec.ts:77`. Reason: that check already refuses the restore while the flag is off, and the test holds that refusal, so the flag-off path changes nothing.
- **Unsigned dump.** An unsigned dump never counts as a backup from the moment the flag is on, and the flag cannot go on without a key from the [A backup signing public key per environment](https://github.com/corekraft/kore/issues/9862). Reason: a backup that no key can vouch for must not pass as protection, so the flag waits for a key.

## Consequences

- No environment changes until the key-list ticket fills the signing key list and `database-backups` is turned on, one environment at a time.
- A restore or a drill that finds no signature refuses the dump, so an operator sees the refusal instead of a silent load.

## Refinement, 2027-01-01: prune keeps only sets that verify

- Only a verified dump set counts as kept. A snapshot counts by its manifest alone.
- A complete set that does not verify is never deleted. Prune names it.
- Prune deletes an incomplete dump older than the oldest kept set.
- A set that changes between check and delete loses nothing. The code verifies kept sets first. Deleted sets are past the count.
- When a group is short because a set does not verify, that group keeps everything. Prune goes on with the other groups by the same rules. The run ends with an error.
- This refinement replaces the dump rule of the Prune bullet in the Decision section. That bullet counts a set as good when its manifest and its signature are present. Reason: presence does not prove that the signature verifies. Only a verified dump set can count as kept. A snapshot counts by its manifest alone.
- A prune of a bucket with a dump group and an empty signing key list deletes nothing and refuses. A snapshot-only bucket needs no key. Reason: without a key, the code cannot check any dump signature, so no dump can count as kept.
- A prune goes on with the other groups when one group is short. Reason: a short group must not block the pruning of the other groups. The run ends with an error, so an operator sees the short group.
