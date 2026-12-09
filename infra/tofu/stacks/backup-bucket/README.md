# Backup bucket stack

The off-host backup target's bucket, on Cloudflare R2
([The off-host backup target is a Cloudflare R2 bucket locked for 13 days and expired at 14](../../../../docs/domains/data-protection/decisions/0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md)).
OpenTofu owns the bucket `kore-backups`, its lock rule and its lifecycle rule.
It owns no key: the box's key and the controller's keys are made by hand, after
the bucket exists.

- **Lock.** Every object is locked for 13 days from its upload. A locked object
  cannot be deleted or overwritten by any key, so the newest 13 daily backups
  are always safe, also from a leaked box key.
- **Lifecycle.** R2 deletes an object 14 days after its upload, one day after
  its lock ends, and aborts a multipart upload that is older than one day. So
  the bucket keeps the newest 14 daily backups and retention needs no prune
  key. If the backup job stops, the lifecycle still deletes by age, and the
  bucket is empty 14 days later: the missed-job alert is what catches that.
- **Location.** The stack sets no location hint and no jurisdiction. R2 chooses
  the location when the bucket is created and never moves it.

## What a person does

The stack is applied by a person from their own machine, never by CI or an
agent. CI only validates it offline (`mise run validate-tofu`). It declares no
backend: the state stays in this directory, is gitignored, and holds only public
facts (the bucket name, its creation date and the rules).

The stack has one run-time value with no default, `TF_VAR_cloudflare_account_id`,
the account id from the Cloudflare dashboard. The OpenTofu token is read from
the environment as `CLOUDFLARE_API_TOKEN`. It is never written to a file.

```sh
cd infra/tofu/stacks/backup-bucket
export TF_VAR_cloudflare_account_id=...  # the account id, from the dashboard
export CLOUDFLARE_API_TOKEN="$(security find-generic-password -s kore.cloudflare.tofu -w)"
tofu init
tofu plan     # a plan that would delete the bucket is refused by prevent_destroy
tofu apply
```

## Token scope

The same OpenTofu token as the zone stack. It needs Account: **Workers R2
Storage: Edit** (shown as Write on an existing token). OpenTofu never creates a
token or a key.

## The bucket keys (made by the owner, by hand)

Make each key after `tofu apply`, in the dashboard under R2, **Manage API
Tokens**, **Create Account API token**, with **Apply to specific buckets
only** set to `kore-backups` and a 12-month TTL. The dashboard shows the
Secret Access Key once.

| Key             | Permission          | Where it is kept                                |
| --------------- | ------------------- | ----------------------------------------------- |
| Box             | Object Read & Write | sops, applied through stdin                     |
| Controller read | Object Read only    | the controller's keychain, and the recovery kit |

R2 has no write-only permission, so the box key can also read and list. The
objects are age-encrypted to public recipients only, so a read gives no
plaintext, and the lock refuses a delete or an overwrite of a backup younger
than 13 days.

## Import list: recovering from lost state

The bucket is the source of truth, so losing the state loses nothing at
Cloudflare. Recover by importing, never by deleting the bucket:

```sh
tofu import cloudflare_r2_bucket.backups '<account_id>/kore-backups/default'
tofu apply
```

The lock and lifecycle resources do not support import in provider 5.29.0.
The `tofu apply` after the import writes them again with the same rules, which
replaces the bucket's rules and changes nothing. After that, `tofu plan` must
show no change.
