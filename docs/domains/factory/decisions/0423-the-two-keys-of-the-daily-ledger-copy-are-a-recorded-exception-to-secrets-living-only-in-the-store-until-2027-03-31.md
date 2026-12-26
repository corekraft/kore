---
status: accepted
summary: The two keys that the second machine of the owner holds for the daily copy of the stage ledger are a recorded exception to secrets living only in the store, until 2027-03-31.
date: 2026-12-26
last-verified: 2026-12-26
---

# ADR 0423: The two keys of the daily ledger copy are a recorded exception to secrets living only in the store, until 2027-03-31

The owner accepted this exception on 2026-12-26.

Source: [A daily copy of the stage ledger off its host, with a proof of the restore](https://github.com/corekraft/kore/issues/9263)

Refs #9263

Refines: [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). That principle allows a key outside the store only when a recorded exception names it. This record is that exception.

Relates to: [The second machine of the owner pulls the daily copy of the stage ledger](0421-the-second-machine-of-the-owner-pulls-the-daily-copy-of-the-stage-ledger.md).

## Context

The second machine of the owner pulls a copy of the stage ledger each day. A pull needs a key on that machine. A restore drill without a person needs a second key there. The secrets store does not serve that machine.

## Decision

The second machine holds these two keys, and no other key for this copy.

| | Fetch key | Ledger identity |
|---|---|---|
| Kind | ssh | age, new, for this copy only |
| Can do | start one forced command that streams the encrypted ledger | decrypt each copy that the stream makes for its public key |
| Cannot do | open a shell, write on the host | fetch, write, read a copy from before its recipient |
| Made | on the second machine | on the second machine |
| Place | a private key file on the second machine, protected by a passphrase that is in the login keychain | the login keychain of the second machine |
| Readers | the user of the machine, an administrator of it, and the processes with their rights | the user of the machine, an administrator of it, and the processes with their rights |
| Rotation | a new pair, the new public key in the role, then a converge | a new pair and a new recipient; old copies leave in 14 days |
| End | remove the public key, then converge | remove the recipient, then delete the item |

- The production recipients stay in the stream. An extra recipient never replaces them. The change that adds the recipient adds a test that fails when it does.
- The second machine uses no production identity for this copy.
- A copy holds each event of the live ledger. A rule says that a ledger file holds no secret value. That is a rule, not a proof.

## The restore drill, and where it stops short

A scheduled job on the second machine decrypts the newest copy each week, without a person. It compares the line count and the digest with the values that the daily job stored, and it measures the time. It sends one line on a pass and on a fail. The host warns when the newest pass is older than 8 days. The drill and this warning are not built yet.

[Restore drills prove each backup](../../../principles/safety/restore-drills-prove-each-backup.md) asks for more in two places. This drill does not meet them, and these two gaps are open. This record takes no exception from that principle. [The ticket of the two gaps](https://github.com/corekraft/kore/issues/9277) holds them.

- The drill restores into a pipe, not into a scratch copy. No plain text reaches the disk.
- The result is a line on the host. It is not drill evidence of the Data protection and recovery domain.

## End

The exception ends on 2027-03-31. The owner then decides again. It ends earlier when the second machine no longer pulls the copy. At the end, both keys go: the public key leaves the role, the recipient leaves the stream, and the two keys leave the second machine.

## Consequences

- A lost second machine loses its copies. The live ledger stays on the host, and a new machine pulls again.
- A lost ledger identity loses no copy, because the production recipients stay.
- The lists of recorded exceptions in the principle and in AGENTS.md name this record.
