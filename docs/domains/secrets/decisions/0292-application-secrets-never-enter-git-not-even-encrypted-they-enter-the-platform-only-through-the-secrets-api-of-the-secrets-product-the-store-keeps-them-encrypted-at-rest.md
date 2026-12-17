---
status: proposed
summary: Application secrets never enter git, even encrypted, and reach the platform only through the Secrets product's API, which keeps them encrypted at rest.
date: 2026-12-17
last-verified: 2026-12-17
---

# ADR 0292: Application secrets never enter git, not even encrypted; they enter the platform only through the secrets API of the Secrets product; the store keeps them encrypted at rest

Source: [Decide how every secret value in git and in encrypted copies moves into the secrets store](https://github.com/corekraft/kore/issues/5704) and [Decision: Which backend sits behind the secrets API: OpenBao (Option A), or a service of our own over Postgres with envelope encryption (Option B)?](https://github.com/corekraft/kore/issues/6325). Owner-main relayed the decision on 2026-12-17.

Refines: [The Sealed Secrets controller seals the backup write key and the DNS-01 token for nonprod and prod](../../../decisions/0272-the-sealed-secrets-controller-seals-the-backup-write-key-and-the-dns-01-token-for-nonprod-and-prod.md)

## Context

Git is public. Anything committed to `corekraft/kore`, even encrypted, reaches every reader. [The Sealed Secrets controller seals the backup write key and the DNS-01 token for nonprod and prod](../../../decisions/0272-the-sealed-secrets-controller-seals-the-backup-write-key-and-the-dns-01-token-for-nonprod-and-prod.md) keeps sops documents in git and seals them for the clusters. That route fits platform secrets. It does not fit application secrets.

The owner decided on 2026-12-17 that the k3s key and the OpenBao unseal key on disk are acceptable, as [The k3s on-disk Secrets key is a second recorded exception to no plaintext on disk](0261-the-k3s-on-disk-secrets-key-is-a-second-recorded-exception-to-no-plaintext-on-disk.md) and [The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md) record. The same day the owner decided that application secrets live in the secrets store, reached through an API, with a database behind it. That API can be the Secrets product.

## Decision

### Application secrets

- An application secret never enters git, not even encrypted. No sops document, sealed copy or other encrypted form of it is committed.
- An application secret enters the platform only through the secrets API of the Secrets product. An agent or a person calls it with a token that holds only the role the call needs. The value goes in the request body. It never goes in a URL or a log.
- The store keeps each application secret encrypted at rest.
- The backend behind the API is undecided. A separate decision brief picks it. This ADR does not choose it.

### Platform secrets

- This ADR amends [The Sealed Secrets controller seals the backup write key and the DNS-01 token for nonprod and prod](../../../decisions/0272-the-sealed-secrets-controller-seals-the-backup-write-key-and-the-dns-01-token-for-nonprod-and-prod.md) for application secrets only. It does not change that route for platform secrets.
- This ADR does not move platform secrets to the API. The sops documents in git that it lists below stay where they are.
- The principle [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md) allows no encrypted secret value outside the store. The encrypted documents in git that the sops rules in `.sops.yaml` cover are these, and this ADR records each one as a proposed time-bound exception:
  - `infra/environments/nonprod/secrets/cloudflare-acme-dns01.enc.yaml`
  - `infra/environments/prod/secrets/cloudflare-acme-dns01.enc.yaml`
  - `infra/environments/vps/secrets/backup-write.enc.yaml`
  - `infra/environments/vps/secrets/cloudflare-acme-dns01.enc.yaml`
  - `infra/environments/vps/secrets/cloudflare-external-dns.enc.yaml`
  - `infra/environments/vps/controller-secrets/backup-write-read.enc.yaml`
  - `infra/environments/local/secrets/sops-canary.enc.yaml`
- Each stays in git until the owner sets its move date. The owner names the dates when accepting this ADR. Until then, no further encrypted platform secret enters git.
- Until the owner accepts this ADR, no new encrypted secret enters git. This includes platform secrets. After acceptance, platform secrets keep the route of the amended ADR.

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
- Proposed: the owner holds both off the box, sealed as the OpenBao recovery shares are. This is a new proposed recorded exception under the principle [Secrets live only in the secrets store](../../../principles/platform/secrets-live-in-the-store.md). Its location is the owner's off-box holding. Its only reader is the owner. Its rotation is open: the owner names it when accepting this ADR.
- Rejected: the API store. A store that holds the key to its own backups cannot be rebuilt when it is lost.
- Rejected: git, because git is public.

## Consequences

- Application secrets have one place to rest, the store. Git and the artifact hold references only.
- Plain values in a Helm release are a named exception, not a default. Third-party charts that need one are listed in the open questions.
- [The OpenBao static seal key is a recorded exception to no plaintext on disk](0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md) and [The k3s on-disk Secrets key is a second recorded exception to no plaintext on disk](0261-the-k3s-on-disk-secrets-key-is-a-second-recorded-exception-to-no-plaintext-on-disk.md) stay the only recorded plaintext-on-disk exceptions. This ADR adds one proposed exception, the off-box recovery credential. It also records the seven encrypted sops documents in git, listed under platform secrets, as a proposed time-bound exception. Neither is accepted until the owner accepts this ADR.
- [Application secrets come from OpenBao, behind the platform secrets contract, one path per suborg](0167-application-secrets-come-from-openbao-behind-the-platform-secrets-contract-one-path-per-suborg.md) stays in force on vps until the decision brief settles the backend. This ADR does not change it.
- Work that adds an encrypted application secret to git waits for the owner's acceptance of this ADR.

## Open questions

- Store backend. The decision brief in [Decision: Which backend sits behind the secrets API: OpenBao (Option A), or a service of our own over Postgres with envelope encryption (Option B)?](https://github.com/corekraft/kore/issues/6325) picks it. It is not yet decided.
- Platform secrets. Do the platform sops documents listed under platform secrets move to the API once it exists? Git holds them today. This ADR says do not move them now.
- Third-party charts. Some take only a plain value in their values. This ADR lists no fix for them. A separate brief lists each such chart.
- Recovery location. The owner confirms or replaces the proposed off-box option, and names the rotation of that exception.
- Move date for each platform sops document listed under platform secrets. The owner sets each date when accepting this ADR. Each time-bound exception has no date until then.
- Acceptance. This ADR stays proposed until the owner accepts it.
