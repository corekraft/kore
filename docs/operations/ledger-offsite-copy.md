# Offsite copy of the stage ledger

This page describes the daily copy of the stage ledger from kore-agents. The copy runs only behind the flag `ledger-offsite-copy`. That flag is off in every overlay. This page does not turn it on.

For database backups, read [backups](backups.md).

## What the copy holds

- The stage ledger of the vps environment. It holds every live event and every archived event, in order.
- The copy reads the ledger and its archive as one history.
- Each copy is one file. Age encrypts the file to the recipients that `.sops.yaml` names for the environment.
- No plaintext reaches disk. The harness passes the ledger to kore on stdin. Kore passes it to age on stdin.
- A manifest sits beside each file. The manifest names the environment and the time of the copy. It names the SHA-256 and the size of the encrypted file, the recipients and the kind of target.
- The manifest does not yet hold the event count or the SHA-256 of the plaintext. Those fields wait on [feat(undercurrent): list the backup bucket and check the total against a limit](https://github.com/corekraft/kore/issues/5838).

## Where it goes

- Today the copy writes to the bucket that `backup.target` names in the vps overlay.
- The OpenTofu stack `infra/tofu/stacks/backup-bucket` declares the bucket for the ledger alone, `kore-stage-ledger`. Moving the copy to that bucket is not built yet.
- Each copy is one object, `<environment>/stage-ledger/<UTC time>.jsonl.age`. Its manifest sits beside it, as `<UTC time>.jsonl.age.manifest.json`.
- A copy never overwrites an earlier copy. The write refuses a key that already exists, so an earlier copy stays as it was.

## How the owner reads a copy

The owner reads a copy on the owner's own machine. The owner needs an age identity whose public key is one of the recipients in `.sops.yaml`. The identity never goes to kore-agents.

1. Download the encrypted file and its manifest from the bucket.
2. Compute the SHA-256 and the size of the encrypted file. Compare them with `artifact.sha256` and `artifact.bytes` in the manifest.
3. Decrypt the file with your identity: `age --decrypt -i <identity file> <encrypted file>`.
4. Read the result. Each line is one event, in order. Count the lines to get the event count.

No command restores a ledger copy yet. The owner reads a copy by hand, as above.

## What the run does now

- **Flag off.** While `ledger-offsite-copy` is off in vps, the run prints a named skip. The skip names the flag. It reads nothing, lists nothing and copies nothing.
- **No credential document.** While the write credential document does not exist, the run prints a named skip. The skip names the missing document and the fix. It copies nothing, and it exits 0.
- **Listing.** With the flag on, the run lists the ledger folder with the copy's own write credential before it encrypts anything. A copy counts as listed when its file and its manifest are both in the folder. The word "listed" is the state name until the read-back check lands. The read-back check reads the bytes back, so a listed copy is not yet proved to be intact.
- **Stale copy.** When the newest listed copy is more than 48 hours old, the run prints a warning on stderr. The warning gives the time of that copy and the time of the run. It means the daily timer missed a run. Read the timer's log with `journalctl -u kore-ledger-copy.service` on kore-agents.
- **Listing denied.** When the target denies the listing, the run prints a freshness-unknown warning on stderr. The warning names the folder and the bucket. It claims nothing fresh. The copy still goes on. The fix is to give the write token the list right on that bucket.
- **Other listing failure.** Any other failure of the listing stops the run. The run encrypts and stores nothing.
- **Missing ledger.** A missing or empty stage ledger stops the run. The run names the cause and copies nothing.

## Which steps stay live

These steps need a person or a live run. The code does not do them.

- **The live run.** On kore-agents, the copy runs once. Then a test restore from the bucket runs on the controller. Both record the event count and the hash. Only after that record exists does `harness flag activate` turn on `ledger-offsite-copy`.
- **The token.** The owner makes an R2 token with Object Read & Write for the one bucket. The owner gives the token to kore-agents as a systemd encrypted credential. The repository holds no token, no encrypted blob and no sops file for it. The unit line and the reader of that credential come in a later pull request.
- **The list right.** When the target denies the listing, the owner grants the token the list right on the bucket. Until then, each run prints the freshness-unknown warning.
- **The timer.** `kore-ledger-copy.timer` runs the copy once a day on kore-agents. The local overlay flag `kore-ledger-copy-timer` turns the timer on or off.
- **The bucket layout and the read-back check.** The Hive-style layout and the check that reads each copy back wait for [feat(undercurrent): list the backup bucket and check the total against a limit](https://github.com/corekraft/kore/issues/5838).
