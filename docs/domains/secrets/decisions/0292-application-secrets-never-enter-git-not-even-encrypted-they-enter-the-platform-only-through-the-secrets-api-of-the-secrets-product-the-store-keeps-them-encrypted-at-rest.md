---
status: accepted
summary: Application secrets never enter git, even encrypted, and reach the platform only through the Secrets product's API, which keeps them encrypted at rest.
date: 2026-12-17
last-verified: 2026-12-17
---

# ADR 0292: Application secrets never enter git, not even encrypted; they enter the platform only through the secrets API of the Secrets product; the store keeps them encrypted at rest

Source: [Decide how every secret value in git and in encrypted copies moves into the secrets store](https://github.com/corekraft/kore/issues/5704) and [Decision: Which backend sits behind the secrets API: OpenBao (Option A), or a service of our own over Postgres with envelope encryption (Option B)?](https://github.com/corekraft/kore/issues/6325). Owner-main relayed the decision on 2026-12-17.

Refines: [The Sealed Secrets controller seals the backup write key and the DNS-01 token for nonprod and prod](../../../decisions/0272-the-sealed-secrets-controller-seals-the-backup-write-key-and-the-dns-01-token-for-nonprod-and-prod.md)

Accepted by the owner on 2026-12-17, through owner-main.

## Context

Git is public. Anything committed to `corekraft/kore`, even encrypted, reaches every reader. [The Sealed Secrets controller seals the backup write key and the DNS-01 token for nonprod and prod](../../../decisions/0272-the-sealed-secrets-controller-seals-the-backup-write-key-and-the-dns-01-token-for-nonprod-and-prod.md) keeps sops documents in git and seals them for the clusters. That route fits platform secrets. It does not fit application secrets.

The owner decided on 2026-12-17 that the k3s key and the OpenBao unseal key on disk are acceptable, as [The k3s on-disk Secrets key is a second recorded exception to no plaintext on disk](0261-the-k3s-on-disk-secrets-key-is-a-second-recorded-exception-to-no-plaintext-on-disk.md) and [The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md) record. The same day the owner decided that application secrets live in the secrets store, reached through an API, with a database behind it. That API can be the Secrets product.

## Decision

### Application secrets

- An application secret never enters git, not even encrypted. No sops document, sealed copy or other encrypted form of it is committed.
- An application secret enters the platform only through the secrets API of the Secrets product. An agent or a person calls it with a token that holds only the role the call needs. The value goes in the request body. It never goes in a URL or a log.
- The store keeps each application secret encrypted at rest.
- The owner chose OpenBao behind the secrets API on 2026-12-17. A store snapshot and off-box copies must exist before any application value goes live.

### Platform secrets

- This ADR amends [The Sealed Secrets controller seals the backup write key and the DNS-01 token for nonprod and prod](../../../decisions/0272-the-sealed-secrets-controller-seals-the-backup-write-key-and-the-dns-01-token-for-nonprod-and-prod.md) for application secrets only. It does not change that route for platform secrets.
- The two `cloudflare-acme-dns01.enc.yaml` documents stay in git, encrypted, as a time-bound exception. The exception ends on an event, not a date. The files move into the store when the secrets API is live on prod, in the first change after that.
- The principle [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md) allows no encrypted secret value outside the store. The encrypted documents in git that the sops rules in `.sops.yaml` cover are these. Each is recorded as a time-bound exception:
  - `infra/environments/nonprod/secrets/cloudflare-acme-dns01.enc.yaml`: ends on the event above.
  - `infra/environments/prod/secrets/cloudflare-acme-dns01.enc.yaml`: ends on the event above.
  - `infra/environments/vps/secrets/backup-write.enc.yaml`: moves into the store when the secrets API is live on vps, in the first change after that.
  - `infra/environments/vps/secrets/cloudflare-acme-dns01.enc.yaml`: moves into the store when the secrets API is live on vps, in the first change after that.
  - `infra/environments/vps/secrets/cloudflare-external-dns.enc.yaml`: moves into the store when the secrets API is live on vps, in the first change after that.
  - `infra/environments/vps/controller-secrets/backup-write-read.enc.yaml`: moves into the store when the secrets API is live on vps, in the first change after that.
  - `infra/environments/local/secrets/sops-canary.enc.yaml`: holds no real secret. It is a test fixture for sops. It goes when sops leaves local.
- No new encrypted secret of any kind enters git until the files above have moved into the store. This includes platform secrets.

### Releases that need a secret

- Git keeps only values that are not secret, and references.
- The API composes each release from the git values and from what the API knows.
- Helm receives a reference to the secret, never the value. A reference is an ExternalSecret or a `secretKeyRef` to a store key.
- Reason: Helm keeps each release in a Secret in the cluster. Argo CD keeps the values in the Application spec, and it caches and shows them. A reference keeps the value on the path from the store to the pod only.

### Delivery to Argo CD

- When Argo CD needs a composed release, the composing API renders it as a signed OCI artifact. Argo CD pulls the artifact by its digest. No private shadow repository is the delivery source.
- The delivery source is set by [The delivery source of each release](../../platform-releases/decisions/0296-the-delivery-source-of-each-release.md). Argo CD's ownership of each release is set by [Argo CD owns each release on kore-nonprod and kore-prod, and the image policy moves into Argo CD](../../portal/decisions/0293-argo-cd-owns-each-release-on-kore-nonprod-and-kore-prod-and-the-image-policy-moves-into-argo-cd.md).
- Secret values stay references in the artifact. The artifact holds a plain value only for a named third-party chart case.
- Argo CD's pull credential comes through the secrets API route, never through git.
- Only the identity of the composing API publishes artifacts. Agents and people do not publish by hand. Each artifact records the public commit it renders. The public repository `corekraft/kore` stays the source of intent.

### Recovery when the store is lost

- The backup read credential and the age identity of the dumps must work when the store is lost. Kore rebuilds from git and from backups in that case.
- The owner holds the age identity off the box, for example in a password manager. The R2 read key has no copy off the box. This is the same as the OpenBao recovery shares for the age identity. Only the owner reads it. The owner rotates the age identity every year, and at once after any suspected exposure.
- This is a recorded exception under the principle [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). Its location is the owner's off-box holding, its reader is the owner, and its rotation is yearly and on suspected exposure.
- For the R2 read key, the off-box holding is the Cloudflare login and its recovery codes. It is not a copy of the key. The owner keeps the recovery codes of the Cloudflare login in the recovery kit. At restore time the owner issues a fresh read key from that login. The owner rotates the Cloudflare recovery codes by hand once a year and after each use. The owner revokes the fresh read key when the restore ends.

  Decided by owner-main on 2026-12-17 (option B of the R2 read key brief).

  The brief: [Decision: Who keeps the off-box copy of the Cloudflare R2 restore read key, and where is it kept?](https://github.com/corekraft/kore/issues/6400).
- Rejected: the API store. A store that holds the key to its own backups cannot be rebuilt when it is lost.
- Rejected: git, because git is public.

### SeaweedFS S3 write identity

- The SeaweedFS S3 write identity is a recorded exception under the principle [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). Its location is a root-only file with mode 0400 and owner root, on the SeaweedFS host disk of kore-vps. The file is outside git. Its reader is the SeaweedFS service. Its reason is that SeaweedFS needs its S3 identities on its own disk.
- Its rotation is by hand by the owner, every year and at once after any suspected exposure. After a rotation the owner replaces the Secret `backup-write` too.
- It ends when the secrets API can hand the identity over.
- The Secret `backup-write` in k3s is the successor of the encrypted file `infra/environments/vps/secrets/backup-write.enc.yaml` of vps, with the same end event.
- Allowed by the owner on 2026-12-17, through owner-main.

## Consequences

- Application secrets have one place to rest, the store. Git and the artifact hold references only.
- Plain values in a Helm release are a named exception, not a default. Third-party charts that need one are listed in the open questions.
- Three exceptions to no plaintext on disk exist. Two are earlier:
  - [The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)
  - [The k3s on-disk Secrets key is a second recorded exception to no plaintext on disk](0261-the-k3s-on-disk-secrets-key-is-a-second-recorded-exception-to-no-plaintext-on-disk.md)
- The third is the SeaweedFS S3 write identity, in its own subsection. The owner allowed it on 2026-12-17, through owner-main.
- This ADR also records the off-box recovery credential. It keeps the seven encrypted sops documents in git as time-bound exceptions, as listed under platform secrets.
- [Application secrets come from OpenBao, behind the platform secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) stays in force on vps. The owner chose OpenBao behind the secrets API on 2026-12-17. This ADR does not change it.
- No new encrypted secret of any kind enters git until the files listed under platform secrets have moved into the store.

## Open questions

- Third-party charts. Some take only a plain value in their values. This ADR lists no fix for them. A separate brief lists each such chart.
