# Offsite copy of the stage ledger

This page describes the daily copy of the stage ledger from kore-agents. The copy runs only behind the flag `ledger-offsite-copy`. That flag is off in every overlay. This page does not turn it on.

**Status, 2026-12-22.** kore-agents expired with kore-vps, so no Ansible run converges it. The steps below that name kore-agents wait for a host that the platform does not have yet. Which host runs the copy is open, on [Decide the seven host roles that no playbook applies after the kore-vps removal](https://github.com/corekraft/kore/issues/8175).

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
- **No credential.** While systemd has loaded no `ledger-copy-write` credential, the run prints a named skip. The skip names the cause: the credentials folder is not set, or no credential sits at the path it looked for. It copies nothing, and it exits 0. The owner creates the credential. The steps are in the section "Owner steps" of [The ledger copy write credential is a recorded exception to secrets living only in the store](https://github.com/corekraft/kore/blob/main/docs/domains/data-protection/decisions/0314-the-ledger-copy-write-credential-is-a-recorded-exception-to-secrets-living-only-in-the-store.md#owner-steps).
- **Listing.** With the flag on, the run lists the ledger folder with the copy's own write credential before it encrypts anything. A copy counts as listed when its file and its manifest are both in the folder. The word "listed" is the state name until the read-back check lands. The read-back check reads the bytes back, so a listed copy is not yet proved to be intact.
- **Stale copy.** When the newest listed copy is more than 48 hours old, the run prints a warning on stderr. The warning gives the time of that copy and the time of the run. It means the daily timer missed a run. Read the timer's log with `journalctl -u kore-ledger-copy.service` on kore-agents.
- **Listing denied.** When the target denies the listing, the run prints a freshness-unknown warning on stderr. The warning names the folder and the bucket. It claims nothing fresh. The copy still goes on. The fix is to give the write token the list right on that bucket.
- **Other listing failure.** Any other failure of the listing stops the run. The run encrypts and stores nothing.
- **Missing ledger.** A missing or empty stage ledger stops the run. The run names the cause and copies nothing.

## The write credential

The copy writes with its own R2 token. The token is for one bucket, with Object Read & Write on that bucket. The repository holds no token, no encrypted blob and no sops file. While `ledger-offsite-copy` is on, the unit loads the credential by its name, `ledger-copy-write`, with `LoadCredentialEncrypted=`. Systemd decrypts it into the credentials folder for the run only. The kore reader reads it from there.

The credential is held on the host as a recorded exception to secrets living only in the store: [The ledger copy write credential is a recorded exception to secrets living only in the store](https://github.com/corekraft/kore/blob/main/docs/domains/data-protection/decisions/0314-the-ledger-copy-write-credential-is-a-recorded-exception-to-secrets-living-only-in-the-store.md).

The credential is one JSON object with exactly two keys, `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`. A document with any other key is refused, and the refusal names the key, never its value.

To give the token to kore-agents, the owner does these steps on kore-agents:

1. Make the R2 token with Object Read & Write on the one bucket. Keep its access key ID and its secret access key.
2. Make the credentials folder if it is missing: `sudo mkdir -p /etc/credstore.encrypted`.
3. Encrypt the credential from standard input, so that no plaintext file is written: `sudo systemd-creds encrypt --name=ledger-copy-write - /etc/credstore.encrypted/ledger-copy-write`.
4. Type the JSON object on standard input, then press Ctrl-D.
5. Check that the file is there: `sudo test -f /etc/credstore.encrypted/ledger-copy-write && echo present`. The check prints only the word.

While `ledger-offsite-copy` is on, no Ansible run stops for the file now, because no playbook converges kore-agents. The copy still prints the named skip and copies nothing until the file is there.

## Which steps stay live

These steps need a person or a live run. The code does not do them.

- **The live run.** On kore-agents, the copy runs once. Then a test restore from the bucket runs on the controller. Both record the event count and the hash. Only after that record exists does `harness flag activate` turn on `ledger-offsite-copy`.
- **The token.** The owner makes the R2 token and gives it to kore-agents, as [The write credential](#the-write-credential) describes. The repository holds no token, no encrypted blob and no sops file for it.
- **The list right.** When the target denies the listing, the owner grants the token the list right on the bucket. Until then, each run prints the freshness-unknown warning.
- **The timer.** `kore-ledger-copy.timer` runs the copy once a day on kore-agents. The local overlay flag `kore-ledger-copy-timer` turns the timer on or off.
- **The bucket layout and the read-back check.** The Hive-style layout and the check that reads each copy back wait for [feat(undercurrent): list the backup bucket and check the total against a limit](https://github.com/corekraft/kore/issues/5838).
