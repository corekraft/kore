---
status: accepted
summary: The ledger copy write credential is one R2 token for the bucket kore-stage-ledger, held as a systemd encrypted credential on kore-agents, a recorded exception to secrets living only in the store until the secrets API serves kore-agents.
date: 2026-12-19
last-verified: 2026-12-19
---

# The ledger copy write credential is a recorded exception to secrets living only in the store

Owner-main approved this under the delegation of the owner, on the conditions of the Decision section.

Source: [Push a daily encrypted stage-ledger copy from kore-agents to Cloudflare R2, behind ledger-offsite-copy](https://github.com/corekraft/kore/issues/3611). The code is in [feat(backup): read the ledger copy credential from a systemd credential](https://github.com/corekraft/kore/pull/7150).

Refines: [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). The principle allows a key only when a recorded exception names it. This record is that exception.

## Context

The daily copy of the stage ledger writes one object to the bucket `kore-stage-ledger` in Cloudflare R2. The copy runs on kore-agents. The copy needs a write credential. That credential is an R2 API token. Its access key and secret key are secret values.

The secrets API is not live yet. Until it is, the store cannot serve the token to kore-agents. So the token sits outside the store, and this record names it.

R2 has no write-only token. Its token levels are Admin Read & Write, Admin Read only, Object Read & Write and Object Read only. Object Read & Write is the lowest level that writes. Cloudflare describes it as read, write and list of objects in the buckets the token names. So R2 cannot give write without read and list. This record does not claim that the token has no read or no list.

The bucket follows [The off-host backup target is a Cloudflare R2 bucket locked for 13 days and expired at 14](0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md). The stack sets a bucket lock on `kore-stage-ledger`. The lock keeps every object for 13 days.

## Decision

- **Scope.** One R2 API token, at the Object Read & Write level, for the bucket `kore-stage-ledger` only. It has no right on another bucket, and no right on another account. R2 has no write-only level, so the token also reads and lists the objects of that bucket. The copy writes one object per run. It lists the ledger folder for the freshness check.
- **The lock blocks deletes.** The bucket lock blocks any delete of an object for 13 days. The owner turns the lock on before the owner makes the token.
- **Where it lives.** The token is one systemd encrypted credential named `ledger-copy-write`, sealed to the host kore-agents. It sits in the folder `/etc/credstore.encrypted`. Only the unit `kore-ledger-copy.service` reads it, through `LoadCredentialEncrypted=ledger-copy-write`. Systemd decrypts it into a folder for that run only. The credential document holds exactly two keys, `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`.
- **Never in the open.** The token never goes in an environment file, in git, in a print or in a log. A refusal of the credential document names the key, never its value.
- **Who creates it.** The owner creates and seals the token. No agent does. The steps are in the section [Owner steps](#owner-steps).
- **Who owns it.** The owner owns this credential alone. The owner creates, seals, rotates and revokes it.
- **Rotation.** The owner rotates the token every year. The owner also rotates it at once after a suspected exposure. The steps are in the section [Rotation and revocation](#rotation-and-revocation).
- **Other credentials.** No other credential for this bucket sits on kore-agents. The write token also reads and lists the bucket, as the Scope bullet says.
- **Freshness check.** The freshness check lists the ledger folder with this token. The owner confirms on screen whether the token has the list right. If the target refuses the list, the copy prints a freshness-unknown warning on stderr and goes on. If the target allows the list, the copy lists the folder and no warning prints. This follows [Offsite copy of the stage ledger](../../../operations/ledger-offsite-copy.md).
- **End.** The exception ends when the secrets API can serve kore-agents. Then the owner moves the token into the store, and the unit reads it from there. The ticket that builds the API has this title and link:

[Build the secrets API in front of OpenBao: a value in the body and a least-role token for each caller, behind a dark flag](https://github.com/corekraft/kore/issues/6369)

## Consequences

- A compromise of kore-agents reads this credential. The credential can write to `kore-stage-ledger`, and it can read and list that bucket, until the owner revokes it.
- Git holds no token, no encrypted blob and no sops file for this credential.
- [AGENTS.md](../../../../AGENTS.md) names this record in its Secrets list.

## Owner steps

The owner does these steps. No agent does them. Use the names in this section. Do not type a value into a file, a log or a message.

Part A is in the Cloudflare dashboard.

1. Open the Cloudflare dashboard. Go to R2 object storage, then Overview.
2. Select the bucket `kore-stage-ledger`. Open its Settings tab. In the Bucket lock rules card, check that the rule `keep-every-object-13-days` is on. If it is not, add it before step 3.
3. Under Account Details, select Manage next to API Tokens.
4. Select Create Account API token.
5. Under Permissions, choose Object Read & Write.
6. Scope the token to the bucket `kore-stage-ledger` only.
7. Create the token. Keep its access key ID and its secret access key on screen for part B only.

Part B is on kore-agents.

8. Make the credentials folder if it is missing: `sudo mkdir -p /etc/credstore.encrypted`
9. Seal the credential from standard input. No plaintext file exists on the disk at any point. Type the JSON object with the two keys `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`, then press Ctrl-D: `sudo systemd-creds encrypt --name=ledger-copy-write - /etc/credstore.encrypted/ledger-copy-write`
10. Check that the file is there. The check prints only the word: `sudo test -f /etc/credstore.encrypted/ledger-copy-write && echo present`

## Rotation and revocation

- **Yearly rotation.** Make a new token with the steps of part A. Remove the old credential file: `sudo rm /etc/credstore.encrypted/ledger-copy-write`. Seal the new one with step 9 and check it with step 10. Then revoke the old token on the API Tokens page, under Account Details in Overview. Cloudflare keeps a token valid until the owner revokes it, or until it expires.
- **Rotation after a suspected exposure.** Revoke the token at once on the same page. Then make and seal a new token, as in yearly rotation.

## When this record ends

The exception ends when the secrets API serves kore-agents, as the ticket in the Decision section names. The owner then moves the token into the store and deletes the credential file on kore-agents.
