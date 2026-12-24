# Backup bucket stack

This stack declares the off-host backup target's buckets, on Cloudflare R2.
The decision is
[The off-host backup target is a Cloudflare R2 bucket locked for 13 days and expired at 14](../../../../docs/domains/data-protection/decisions/0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md).

The decision names four buckets. The stack declares three of them today:

- `kore-backups` holds the prod database backups, including the prod Flagger backups.
- `kore-stage-ledger` holds the copy of the stage ledger. Its key scope is this
  bucket only.
- This stack declares `kore-flagger-backups`, but no Flagger backup goes into it.
  Flagger backups of prod go into `kore-backups`. Flagger backups of nonprod go
  into `kore-backups-nonprod` at the usual path, once a later change declares
  that bucket. A person makes no key for this bucket. This stack declares the
  bucket until a later change removes it.

The fourth bucket, `kore-backups-nonprod`, will hold the nonprod database backups
and the nonprod Flagger backups. A required later change adds it, with a 2-day
lock and a 3-day expiry. The stack does not declare it yet.

OpenTofu owns each bucket, its lock rule and its lifecycle rule. OpenTofu owns
no key. A person makes each key by hand, after the bucket exists.

- **Lock.** The lock rule of each of `kore-backups`, `kore-stage-ledger` and
  `kore-flagger-backups` locks every object for 13 days from its upload. The lock
  rule of `kore-backups-nonprod`, once declared, locks every object for 2 days. No
  key can delete or overwrite a locked object. The newest 13 daily copies of prod
  stay safe, also when a box key leaks.
- **Lifecycle.** Each of `kore-backups`, `kore-stage-ledger` and
  `kore-flagger-backups` deletes an object 14 days after its upload. That is one
  day after its lock ends. Each of them also aborts a multipart upload that is
  older than one day. So `kore-backups` keeps the newest 14 daily copies, and needs
  no prune key. Once a later change declares `kore-backups-nonprod`, its objects
  expire at 3 days, and it keeps the newest 3 daily copies. If the backup job
  stops, the lifecycle still empties each declared bucket later, so the
  missed-job alert catches the stop first.
- **Location.** No bucket sets a jurisdiction. R2 chooses the location of each
  bucket when it creates the bucket, and R2 never moves it.
- **Size watch.** The account gets 10 GB of free R2 storage. The estimate for
  the first two buckets is about 7 GB. The Flagger database has no estimate yet.
  The nonprod bucket has no estimate yet. The owner's ceiling is
  1 US dollar each month. Check the storage of all buckets in the dashboard
  each month. The owner decides the next step if a bill goes above 1 US dollar.

## What a person does

A person applies the stack from their own machine, never by CI or an agent. CI
validates the stack offline (`mise run validate-tofu`). The stack declares no
backend. The state stays in this directory. Git ignores the state. The state
holds only public facts: the bucket names, their creation dates and the rules.

The stack has one run-time value with no default, `TF_VAR_cloudflare_account_id`,
the account id from the Cloudflare dashboard. The OpenTofu token comes from the
environment as `CLOUDFLARE_API_TOKEN`. Never write the token to a file.

```sh
cd infra/tofu/stacks/backup-bucket
export TF_VAR_cloudflare_account_id=...  # the account id, from the dashboard
export CLOUDFLARE_API_TOKEN="$(security find-generic-password -s kore.cloudflare.tofu -w)"
tofu init
tofu plan     # a plan that would delete the bucket is refused by prevent_destroy
tofu apply
```

## Token scope

The same OpenTofu token as the zone stack. The token needs the account
permission **Workers R2 Storage: Edit**. The dashboard shows it as Write on an
existing token. OpenTofu never creates a token or a key.

## The bucket keys (made by the owner, by hand)

Make each key after `tofu apply`, in the dashboard under R2. Choose **Manage API
Tokens**, then **Create Account API token**. Set **Apply to specific buckets
only** to the one bucket that the key serves, and set a 12-month TTL. The
dashboard shows the Secret Access Key once. A token scope is per bucket, so each
bucket needs its own key.

The write keys of kore-nonprod and kore-prod take the 12-month TTL. A person
still replaces and revokes each of them every 90 days. A person makes neither write key until its Order of entry is complete. The entries are in [The backup write key is a recorded exception to secrets living only in the store](../../../../docs/domains/data-protection/decisions/0397-the-backup-write-key-is-a-recorded-exception-to-secrets-living-only-in-the-store.md).

| Key                 | Bucket                                                  | Permission          | Where it is kept                                    |
| ------------------- | ------------------------------------------------------- | ------------------- | --------------------------------------------------- |
| Box                 | kore-backups                                            | Object Read & Write | sops, applied through stdin                         |
| Controller read     | kore-backups                                            | Object Read only    | the controller's keychain, and the recovery kit     |
| Stage-ledger copy   | kore-stage-ledger                                       | Object Read & Write | the stage-ledger copy's own change sets it          |
| Write, kore-prod    | kore-backups                                            | Object Read & Write | Secret `backup-write`, rotated every 90 days        |
| Write, kore-nonprod | kore-backups-nonprod (later change)                     | Object Read & Write | Secret `backup-write`, rotated every 90 days        |
| Flagger backup      | kore-backups for prod, kore-backups-nonprod for nonprod | none                | none; each environment's backup key will write them |

The Box key is the vps key. Before a person makes the kore-prod key, a person withdraws the Box key and makes no new one.

R2 has no write-only permission. So the box key can also read and list. The
objects are age-encrypted to public recipients only. A read gives no plaintext.
The lock of each of `kore-backups`, `kore-stage-ledger` and `kore-flagger-backups`
refuses a delete or an overwrite of an object younger than 13 days. Once
`kore-backups-nonprod` is declared, its lock refuses that for an object younger
than 2 days.

## Import list: recovering from lost state

The buckets are the source of truth, so losing the state loses nothing at
Cloudflare. Recover by importing, never by deleting a bucket. Import each
bucket, then apply:

```sh
tofu import cloudflare_r2_bucket.backups '<account_id>/kore-backups/default'
tofu import cloudflare_r2_bucket.stage_ledger '<account_id>/kore-stage-ledger/default'
tofu import cloudflare_r2_bucket.flagger_backups '<account_id>/kore-flagger-backups/default'
tofu apply
```

The lock and lifecycle resources do not support import in provider 5.29.0.
The `tofu apply` after the import writes them again with the same rules, so it
changes nothing. After that, `tofu plan` shows no change.
