---
summary: Rotate the k3s on-disk Secrets key by hand with k3s secrets-encrypt rotate-keys on a k3s server host, and check that the rotation finishes.
last-verified: 2026-12-12
---

# Runbook: rotate the k3s Secrets key by hand

This runbook rotates the key that k3s uses to encrypt Secrets in its datastore. The key is a second recorded exception to the rule that secrets never touch disk in plaintext. Read [The k3s on-disk Secrets key is a second recorded exception to no plaintext on disk](../decisions/0260-the-k3s-on-disk-secrets-key-is-a-second-recorded-exception-to-no-plaintext-on-disk.md) first.

An operator runs this runbook by hand. No timer, schedule or workflow rotates the key.

## Before you start

- This runbook applies to the host `kore-vps` in the vps environment, and to no other host.
- Log in to `kore-vps` as the `debian` user. Use `sudo` for each command.
- The host runs one k3s server. Rotation runs on that server only.
- Do not print, copy or paste the key file at `/var/lib/rancher/k3s/server/cred/encryption-config.json`.
- Do not copy the k3s data directory off the host while you run this runbook.

## Steps

1. Check the current state with `sudo k3s secrets-encrypt status`.
2. Stop if Encryption Status is not Enabled. Stop if a rotation is still in progress.
3. Start the rotation with `sudo k3s secrets-encrypt rotate-keys`.
4. Run `sudo k3s secrets-encrypt status` again. Repeat it until the rotation stage reads `reencrypt_finished`.
5. Confirm that the status reports that all hashes match.
6. List the Secrets with `sudo k3s kubectl get secrets --all-namespaces`. The command shows names and types, not values. Confirm that it lists the Secrets without an error.

## If a step fails

1. Stop. Do not delete the key file, and do not edit the datastore.
2. Do not run `rotate-keys` again.
3. Read the k3s log with `sudo journalctl -u k3s --since "1 hour ago"`.
4. Give the owner the output of the status command and the last lines of the log.

## After the rotation

Tell the owner the date of the rotation and the final stage.
