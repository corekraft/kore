---
status: proposed
summary: The one-time copies of the production sign-in database and the Undercurrent database, encrypted to the production recipients and held in one private folder on an operator's machine, are a recorded exception to secrets living only in the store, and the exception ends when the daily backup and its restore are proven.
date: 2026-12-23
last-verified: 2026-12-23
---

# The one-time production database copy is a recorded exception to secrets living only in the store, ending when the daily backup and its restore are proven

The owner has not said yes to this record yet. Until the owner says yes, the status remains proposed. This record gives no consent for a new run against production.

Source: [Keep the prod database export with its restore proof in the repository, with a test](https://github.com/corekraft/kore/issues/8824)

Refs #8824

Refines: [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). The principle says that a secret value does not exist outside the store, in plaintext or encrypted. This record is the recorded exception that the principle needs for these copies. The principle's list of recorded exceptions names this record.

## Context

A restore test of the production databases needs a copy of their data. The copy holds secret values: sign-in sessions, keys and password hashes. The principle allows a secret value outside the store only when a recorded exception names it. This record is that exception. It covers only the copies that the Decision section lists.

The runs of 2026-12-23 made copies already. They stay.

The ticket [The export leaves out short-lived session rows](https://github.com/corekraft/kore/issues/8875) would make this exception smaller, because a copy without the short-lived session rows holds less.

## Decision

- **Scope.** This record covers the three copies made by the runs of 2026-12-23. It also covers one fresh copy of each of the two databases, for a one-time restore test. One run makes two files. A later run needs its own yes from the owner and one dated line in this record, with no new record.
- **Fresh copy.** One fresh copy of each of the two databases comes from one production run of the last merged version of the export script. One run makes two files. Its reason is to prove the script from the repository on production. It has no fixed time. It comes only after the owner says yes and an owner-main line gives the checksum of the script.
- **Contents.** The copy holds sign-in sessions, keys and password hashes. age encrypts it for the production recipients.
- **Where it sits.** One private folder on the machine of the operator who runs the proof.
- **Copies already made.** The runs of 2026-12-23 made three copies.
- **Who can read.** Only the holder of a production recipient identity can read a copy.
- **At rest.** Disk encryption also covers the disk of the operator's machine, the disk of the Docker machine and the swap. An agent session made a read-only check of this at 21:43Z on 2026-12-23. The same check read that no machine backup takes a copy. No person has checked the encryption.
- **Files of the runs of 2026-12-23.** The operator's machine still holds two kinds of file from those runs. This record names each kind by its kind only.
  - Encrypted export files.
  - Their manifests. A manifest is plain text. It holds names, the date, the public recipient, the size and a checksum. It holds no row data.
- **Proof folder.** The proof folder of the runs of 2026-12-23 no longer exists. Someone deleted it after the passed run. A later run writes a proof folder again. That folder holds plain files with no row data.
- **Clear text.** Clear text exists only in memory, for the minutes of the restore test, in the restore pipe and in a local container with no network. No error file exists. No run had a failed restore.
- **Limits.** owner-main holds the limits of the protection in a private record, named Limits of the protection of the one-time production database copy.
- **Rotation, on a suspected leak of a copy or of its key.**
  - End each sign-in session.
  - Replace each key that the databases hold. The client keys of applications in the sign-in system count as such keys.
  - Require a new password for each password account.
  - Each account with a one-time code enrols again.
  - If someone suspects the key, make a new age key pair for the backups.
  - No test proves these steps.
  - Without a suspected leak, nothing rotates.
- **Condition.** No sync tool may take the folder. A read-only check at 21:44Z on 2026-12-23 found that no sync tool takes the folder. An agent checks again before each run. No machine backup takes a copy.
- **Condition for the fresh copy and for each later run.**
  - Only the last merged version of the export script may run. That script comes from the ticket [Keep the prod database export with its restore proof in the repository, with a test](https://github.com/corekraft/kore/issues/8824).
  - In that version, the raw error text of the database never reaches the disk. The script keeps one line with the SQLSTATE and the line number. That line holds no row data.
- **End.** The operator deletes the copies when the daily backup and its restore are proven.
  - "Proven" means a passed restore drill on a daily backup of both databases.
  - A comment on [Keep the prod database export with its restore proof in the repository, with a test](https://github.com/corekraft/kore/issues/8824) logs the deletion.
  - The latest date is 2027-03-31. If the daily backup is not proven by then, the owner decides again.
  - After the fresh copy passes its proof, someone asks the owner about deletion of the three older copies.

## Consequences

- Until the operator deletes the copies, the exception stands.
- Ticket [The export leaves out short-lived session rows](https://github.com/corekraft/kore/issues/8875) is the way to make this exception smaller.
- This record adds itself to the list of recorded exceptions in [AGENTS.md](../../../../AGENTS.md) and in the principle.

## Open for the owner

- Yes or no to this record. The status stays proposed.
