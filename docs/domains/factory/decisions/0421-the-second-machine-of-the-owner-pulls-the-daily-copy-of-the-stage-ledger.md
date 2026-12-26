---
status: accepted
summary: The second machine of the owner pulls the daily copy of the stage ledger over ssh, through one forced command that streams it age-encrypted, so no new secret enters the host and nothing bills.
date: 2026-12-26
last-verified: 2026-12-26
---

# ADR 0421: The second machine of the owner pulls the daily copy of the stage ledger

Source: [A daily copy of the stage ledger off its host, with a proof of the restore](https://github.com/corekraft/kore/issues/9263)

## Context

The stage ledger holds the live events of the vps environment. A copy must leave its host. The other choice was the backup bucket. [The off-host backup target is a Cloudflare R2 bucket locked for 13 days and expired at 14](../../data-protection/decisions/0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md) sets it up. This copy does not use the bucket, because the bucket can bill. A pull that the owner's second machine starts needs no bucket and no new secret on the host.

## Decision

- **A pull.** The second machine of the owner pulls the copy. Each pull is one ssh connection to one forced command. The command streams the live ledger file, gzipped and encrypted with age to the prod recipients that `.sops.yaml` names.
- **No new secret on the host.** The host holds only the public key of the second machine. The age identity stays on the second machine.
- **Fourteen copies.** The second machine keeps 14 daily copies. Each run decrypts the copy and compares its line count and its SHA-256 with the values that the stream prints on its error output.
- **The key.** The key line has `restrict` and one forced command. A person adds the public key to the role variables in a pull request, so git holds it. The agents role refuses a pull key that is one of the agent account's own keys. It writes the key line only while the flag is on and the public key is not empty.
- **The pull time.** The host records the time of each sent stream. That note does not prove that the other machine could decrypt the copy. The decrypt and the comparison on the second machine are the proof.
- **What the copy holds.** The copy holds the live ledger file only. This copy does not hold archived events. A change of this needs a change of the stream command.
- **The warning.** When the last pull is more than 48 hours old, an hourly command sends a warning to the lead session.
- **The backup target does not carry this copy.** [The box is rebuilt from git, GHCR and backups under a recovery hold](../../../decisions/0156-the-box-is-rebuilt-from-git-ghcr-and-backups-under-a-recovery-hold.md) decides that the ledger goes to the backup target each day. This record changes that for the second machine. Its copy goes by a pull, because the backup target can bill. The flag `ledger-offsite-copy` and its code stay as they are. This record does not remove them.
- **The flag.** The flag `agent-runner-ledger-pull` is off.

## Consequences

- The pull adds no cost and no bucket.
- A copy that the second machine cannot decrypt is not proved by the host's note. Only the second machine's comparison proves it.
- A change to what the copy holds changes the stream command, and this record with it.
