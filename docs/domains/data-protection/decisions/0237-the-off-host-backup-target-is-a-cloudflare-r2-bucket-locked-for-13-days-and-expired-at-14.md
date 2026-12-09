---
status: proposed
summary: The off-host backup target is one Cloudflare R2 bucket, kore-backups, made by a person-applied OpenTofu stack with no backend; every object is locked for 13 days and expired by R2 at 14, so retention needs no prune key; R2 has no write-only key, so the box holds an Object Read & Write key limited to the bucket and the lock, not the key, is what stops a delete.
date: 2026-12-08
last-verified: 2026-12-08
---

# ADR 0237: The off-host backup target is a Cloudflare R2 bucket locked for 13 days and expired at 14

Refines [Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller](0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md)
(the provider was still to be picked, and the box's credential was write-only).
Builds on [One Cloudflare zone holds the platform domain; OpenTofu owns fixed records and external-dns owns route records](../../names-certificates/decisions/0163-one-cloudflare-zone-holds-the-platform-domain-opentofu-owns-fixed-records-and-external-dns-owns-route-records.md)
(the same Cloudflare account, and the same rules for a person-applied stack).

## Status

Proposed on 2026-12-08. The owner decided two parts in a working session:
the provider is Cloudflare R2, made by OpenTofu, and objects are deleted after
14 days because no service with data is live yet. The other parts, the 13-day
lock and the Object Read & Write box key that replaces the write-only
credential, wait for the owner's yes.

## Context

The backup decision asks for an S3-compatible bucket outside the box's failure
domain, with object lock, and a box credential that can create objects but
never delete or overwrite them. The owner already holds the Cloudflare account
for the platform zone, and an OpenTofu token for it.

R2 differs from S3 in two ways that matter here. It has bucket lock rules
(retention by prefix and age) in place of S3 Object Lock, and its keys have
four fixed levels (Admin Read & Write, Admin Read only, Object Read & Write,
Object Read only), with no write-only level.

## Decision

- **The provider is Cloudflare R2.** One bucket, `kore-backups`, in the same
  account as the platform zone. The name is fixed in the repository: R2 bucket
  names are per account and the name reveals nothing.
- **A separate stack, `infra/tofu/stacks/backup-bucket`.** Not the zone stack:
  the bucket belongs to data protection, and applying the zone stack has its
  own first-run steps. It follows the zone stack's rules: applied by a person,
  never by CI or an agent; no backend; local, gitignored state with only
  public facts; the provider pinned to the zone stack's version; the account
  id a run-time value with no default; `prevent_destroy` on the bucket.
- **Locked for 13 days, expired at 14.** One lock rule locks every object for
  13 days from its upload. One lifecycle rule deletes every object 14 days
  after its upload and aborts a multipart upload older than one day. The
  bucket keeps the newest 14 daily backups, as the backup decision asks, and
  retention needs no prune key. The lock must end before the expiry, or R2
  cannot delete the object.
- **The box holds an Object Read & Write key, limited to this bucket.** It
  is the narrowest R2 level that can write. It can read and list, but every
  object is age-encrypted to public recipients only, so a read gives no
  plaintext. It can delete or overwrite only an object older than 13 days,
  which the lifecycle deletes one day later anyway. The controller holds an
  Object Read only key for restores. Both keys are made by hand in the
  dashboard after the bucket exists; OpenTofu creates no key.

## Consequences

- `kore backup policy` prints an S3 policy that R2 cannot apply. The R2 key
  level and the lock replace it for this target.
- Expiry is by age, not by count. If the backup job stops, R2 still deletes
  each object at 14 days, so the bucket is empty 14 days after the last
  success. The missed-job alert of the backup decision is what catches a
  stopped job, long before that.
- The 14-day expiry is for the time before a service with data is live. A
  longer window is a change to this stack and to this decision.
- The vps overlay still declares no `backup.target`. Declaring it as kind
  `off-host` with this bucket, and the box key's sops document, are separate
  changes.
