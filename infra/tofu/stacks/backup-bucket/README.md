# Backup bucket stack

This stack declares the off-host backup target's buckets, on Cloudflare R2.
The decision is
[The off-host backup target is a Cloudflare R2 bucket locked for 13 days and expired at 14](../../../../docs/domains/data-protection/decisions/0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md).

The stack holds four buckets:

- `kore-backups` holds the database backups of vps and prod.
- `kore-backups-nonprod` holds the database backups of nonprod. The nonprod
  overlay names this bucket and keeps 3 daily copies. The vps and prod overlays
  keep `kore-backups` and 14 daily copies.
- `kore-stage-ledger` holds the copy of the stage ledger. Its key scope is this
  bucket only.
- `kore-flagger-backups` holds the backups of the Flagger database. The path of
  each object starts with `<org>/<suborg>/svc/<service>/`.

OpenTofu owns each bucket, its lock rule and its lifecycle rule. OpenTofu owns
no key. A person makes each key by hand, after the bucket exists.

- **Lock.** The lock rule locks every object for 13 days from its upload, or for
  2 days in `kore-backups-nonprod`. No key can delete or overwrite a locked
  object. The newest 13 daily copies stay safe, also when a box key leaks. In
  `kore-backups-nonprod`, the newest 2 stay safe.
- **Lifecycle.** R2 deletes an object 14 days after its upload, or 3 days after
  it in `kore-backups-nonprod`. That is one day after its lock ends. R2 also
  aborts a multipart upload that is older than one day. So `kore-backups` and the
  other buckets keep the newest 14 daily copies, and `kore-backups-nonprod`
  keeps the newest 3. R2 may delete an object up to 24 hours after its expiry.
  If the backup job stops, the lifecycle empties each bucket 14 days later, or 3
  days later in `kore-backups-nonprod`. The alarm for a missed backup must speak
  before that. No alarm reads the job's last success yet.
- **Location.** No bucket sets a jurisdiction. R2 chooses the location of each
  bucket when it creates the bucket, and R2 never moves it.
- **Size watch.** The account gets 10 GB of free R2 storage. The estimate for
  `kore-backups` and `kore-stage-ledger` is about 7 GB. The nonprod bucket and
  the Flagger database have no estimate yet. The nonprod bucket keeps 3 copies, so
  it holds about 3/14 of what a 14-copy bucket of the same databases holds. The
  owner's ceiling is 1 US dollar each month.
  Check the storage of all buckets in the dashboard each month. The owner
  decides the next step if a bill goes above 1 US dollar.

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
only** to the one bucket that the key serves. A person sets the lifetime of the
key at the provider to about 100 days, not 12 months. Thus a forgotten key ends
by itself soon after its 90 days. The dashboard shows the Secret Access Key once. A token scope is per bucket, so each
bucket needs its own key.

| Key                     | Bucket               | Permission          | Where it is kept                                    |
| ----------------------- | -------------------- | ------------------- | --------------------------------------------------- |
| Box                     | kore-backups         | Object Read & Write | sops, applied through stdin                         |
| Nonprod box             | kore-backups-nonprod | Object Read & Write | the nonprod secret `backup-write`, once made        |
| Controller read         | kore-backups         | Object Read only    | the controller's keychain, and the recovery kit     |
| Nonprod controller read | kore-backups-nonprod | Object Read only    | the controller's keychain, and the recovery kit     |
| Stage-ledger copy       | kore-stage-ledger    | Object Read & Write | the stage-ledger copy's own change sets it          |
| Flagger backup          | kore-flagger-backups | Object Read & Write | the change that turns on the Flagger backup sets it |

R2 has no write-only permission. So the box key can also read and list. The
objects are age-encrypted to public recipients only. A read gives no plaintext.
The lock refuses a delete or an overwrite of a backup younger than 13 days, or
younger than 2 days in `kore-backups-nonprod`.

## Import list: recovering from lost state

The buckets are the source of truth, so losing the state loses nothing at
Cloudflare. Recover by importing, never by deleting a bucket. Import each
bucket, then apply:

```sh
tofu import cloudflare_r2_bucket.backups '<account_id>/kore-backups/default'
tofu import cloudflare_r2_bucket.nonprod_backups '<account_id>/kore-backups-nonprod/default'
tofu import cloudflare_r2_bucket.stage_ledger '<account_id>/kore-stage-ledger/default'
tofu import cloudflare_r2_bucket.flagger_backups '<account_id>/kore-flagger-backups/default'
tofu apply
```

The lock and lifecycle resources do not support import in provider 5.29.0.
The `tofu apply` after the import writes them again with the same rules, so it
changes nothing. After that, `tofu plan` shows no change.
