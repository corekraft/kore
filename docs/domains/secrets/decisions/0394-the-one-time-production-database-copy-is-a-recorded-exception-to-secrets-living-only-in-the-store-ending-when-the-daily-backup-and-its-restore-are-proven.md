---
status: proposed
summary: The one-time copy of the production sign-in database and the Undercurrent database, encrypted to the production recipients and held in one private folder on an operator's machine, is a recorded exception to secrets living only in the store, and it ends when the daily backup and its restore are proven.
date: 2026-12-23
last-verified: 2026-12-23
---

# The one-time production database copy is a recorded exception to secrets living only in the store, ending when the daily backup and its restore are proven

The owner has not said yes to this record yet. Until the owner says yes, the status remains proposed. This record gives no consent for a new run against production.

Source: [Keep the prod database export with its restore proof in the repository, with a test](https://github.com/corekraft/kore/issues/8824)

Refs #8824

Refines: [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). The principle says that a secret value does not exist outside the store, in plaintext or encrypted. This record names one copy that breaks that rule. The principle's list of recorded exceptions does not yet name this record.

## Context

A restore test of the production databases needs a copy of their data. The copy holds secret values: sign-in sessions, keys and password hashes. The principle allows a secret value outside the store only when a recorded exception names it. This record is that exception. It covers only the three copies that the Decision section lists.

A run on 2026-12-23 made copies of the databases already. They stay, because they are the only copies off the server.

The ticket [The export leaves out short-lived session rows](https://github.com/corekraft/kore/issues/8875) would make this exception smaller, because a copy without the short-lived session rows holds less.

## Decision

- **Scope.** The three copies listed below, made by the runs of 2026-12-23 for a one-time restore test. This record covers those copies. It does not cover a later run.
- **Contents.** The copy holds sign-in sessions, keys and password hashes. age encrypts it for the production recipients.
- **Where it sits.** One private folder on the machine of the operator who runs the proof.
- **Copies already made.** The runs of 2026-12-23 made these copies, named by database and UTC time:
  - the Undercurrent database at 18:56Z,
  - the Undercurrent database at 19:05Z,
  - the sign-in database at 19:06Z.
- **Who can read.** Only the holder of a production recipient identity can read a copy.
- **At rest.** Disk encryption also covers the disk of the operator's machine, the disk of the Docker machine and the swap. An agent session made a read-only check of this at 21:43Z on 2026-12-23. The same check read that no machine backup takes a copy. No person has checked the encryption.
- **Files of the runs of 2026-12-23.** The operator's machine still holds two kinds of file from those runs. This record names each kind by its kind only.
  - Encrypted export files.
  - Their manifests. A manifest is plain text. It holds names, the date, the public recipient, the size and a checksum. It holds no row data.
- **Proof folder.** The proof folder of the runs of 2026-12-23 no longer exists. Someone deleted it after the passed run. A later run writes a proof folder again. That folder holds plain files with no row data.
- **Clear text.** Clear text exists only in memory, for the minutes of the restore test, in the restore pipe and in a local container with no network. No error file exists. No run had a failed restore.
- **Rotation.** This record has no rotation rule. It names no rule for the secrets in the copy, for replacing the copy, or for a suspected leak. The copies already exist. A yes to this record needs a rotation rule first, and the owner decides that rule.
- **Condition.** No sync tool may take the folder. No machine backup takes a copy. Nobody has checked any sync tool yet.
- **Condition for a later run.** This record permits no later run. A later run needs its own record and its own yes from the owner.
  - Only the last merged version of the export script may run. That script comes from the ticket [Keep the prod database export with its restore proof in the repository, with a test](https://github.com/corekraft/kore/issues/8824).
  - In that version, the raw error text of the database never reaches the disk. The script keeps one line with the SQLSTATE and the line number. That line holds no row data.
- **End.** Someone deletes the copies when the daily backup and its restore are proven. This record does not yet name who deletes the copies, what counts as proven, or how someone logs the deletion. The owner decides these.

## Consequences

- Disk encryption protects a copy only while its machine is off. The key that opens the copy is on the same machine. A person who gets into a running machine can read the copy.
- Until someone deletes the copies, the exception stands. The copies are the only copies off the server, so deleting them also removes that copy of the data.
- Ticket [The export leaves out short-lived session rows](https://github.com/corekraft/kore/issues/8875) is the way to make this exception smaller.
- This record does not change the list of recorded exceptions in [AGENTS.md](../../../../AGENTS.md) or in the principle.

## Open for the owner

- Yes or no to this record. The status stays proposed until the owner says yes.
- Who checks the sync tools, and before which run. The condition above stays until someone does.
- A rotation rule for the secrets in the copy, including after a suspected leak. A yes to this record needs it.
- Who deletes the copies, what counts as proven, and how someone logs the deletion.
- Whether the principle's list of recorded exceptions and [AGENTS.md](../../../../AGENTS.md) name this record.
