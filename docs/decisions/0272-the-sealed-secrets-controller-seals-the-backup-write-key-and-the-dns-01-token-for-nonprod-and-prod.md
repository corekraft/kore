---
status: proposed
scope: platform
summary: On nonprod and prod, a Sealed Secrets controller makes its own key in the cluster. While the backup write key exception holds, it seals only the DNS-01 token, derived from a sops document in git.
date: 2026-12-12
last-verified: 2026-12-12
---

# ADR 0272: The Sealed Secrets controller seals the backup write key and the DNS-01 token for nonprod and prod

Source: [`docs/domains/secrets/CHARTER.md`](../domains/secrets/CHARTER.md)

## Context

The owner direction of 2026-12-12 says that every update to kore-nonprod and kore-prod goes through Argo CD from git. No agent gets a kubeconfig, and no person converges a cluster by hand. The one allowed hand step is the first install of Argo CD. The owner direction appears in [Decision: Which route carries a merge to main to kore-nonprod and kore-prod through Argo CD alone?](https://github.com/corekraft/kore/issues/5136).

Two kinds of secret on these clusters need a sealed form. The first is the backup write key, whose sops source is [`backup-write.enc.yaml`](../../infra/environments/vps/secrets/backup-write.enc.yaml). It writes to the off-host target in [The off-host backup target is a Cloudflare R2 bucket locked for 13 days and expired at 14](../domains/data-protection/decisions/0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md). The second is the cert-manager DNS-01 token, whose sops source is [`cloudflare-acme-dns01.enc.yaml`](../../infra/environments/vps/secrets/cloudflare-acme-dns01.enc.yaml).

Two delivery methods fail the route:

- KSOPS needs a private key Secret, and a person applies that key by hand. Argo CD would also decrypt with it. The route keeps decryption off Argo CD.
- `kore secrets backup` needs a kubeconfig on the controller. The route gives no agent a kubeconfig.

## Decision

- The controller is the `sealed-secrets` platform component. It runs in its own namespace, `sealed-secrets`, behind the `sealed-secrets` flag. The flag is off in nonprod and prod. This change installs no SealedSecret.
- The controller makes its own private key inside the cluster. The key is a Secret in the controller's namespace. No person keeps a copy of the key, and no key backup exists. The key never enters git, and no tool writes it to disk.
- Each sealed secret has one source: the sops document in git. Owner-relay derives each sealed copy from that document. The copy has no second owner, so [One owner for the token source; rotation rolls consumers](../domains/secrets/decisions/0075-token-source-has-one-owner-and-rotation-rolls-consumers.md) holds.
- Owner-relay streams `sops --decrypt` into `kubeseal` through a pipe. No plaintext reaches a disk, as [AGENTS.md](../principles/platform/README.md) requires.
- The sealed secrets are the backup write key and the DNS-01 token for each of nonprod and prod. Which clusters hold the backup write key stays open, as the open questions state.
- The Argo CD git and registry credentials are not sealed. They belong to the first install of Argo CD.
- This change merges the component behind its off flag. Argo CD delivers the component to nonprod and prod later, after its first install. The flag turns on only after a recorded live run, as [AGENTS.md](../principles/platform/README.md) requires.
- [Platform image mirror](../domains/images/decisions/0033-platform-image-mirror.md), an accepted decision, governs the controller image. The upstream image `docker.io/bitnami/sealed-secrets-controller:0.41.2` has no cosign signature, and owner-relay's check found none. The release job mirrors the pinned digest bit-identically and signs the mirror, so the deployed controller image is a signed mirror digest. The catalog entry in [`approved-images.yaml`](../../infra/catalog/approved-images.yaml) stays as it is, and it keeps recording the image as unsigned upstream.
- The flag needs nothing more than the usual activation. It turns on through `harness flag activate` after a recorded live run. That decision records that a tagged run has not yet proven the mirror, so the live run is the check.
- The certificate read. Owner-relay reads the controller certificate in the same session as the first install of Argo CD. It waits until deployment `sealed-secrets` is ready. Then it runs `kubeseal --fetch-cert --controller-namespace sealed-secrets --controller-name sealed-secrets`, and it commits the public PEM under `infra/environments/<env>/`. Every later seal runs offline with `kubeseal --cert <file>`, fed by the sops stream. A rebuilt cluster makes a new key and needs the same read.

## Consequences

- Losing the cluster loses the controller key, and every SealedSecret then stays undecryptable. The fix is a reseal. Owner-relay seals each secret again from its sops source, which stays in git. A reseal needs the age identity that the sops documents name.
- A reseal is a hand step. The owner direction allows one hand step, the first install of Argo CD. The reseal therefore needs its own owner decision, listed under open questions.
- The controller key sits in a Kubernetes Secret. The k3s data directory protects it on disk, as [The k3s on-disk Secrets key is a second recorded exception to no plaintext on disk](../domains/secrets/decisions/0261-the-k3s-on-disk-secrets-key-is-a-second-recorded-exception-to-no-plaintext-on-disk.md) records.
- Nonprod and prod take sealed copies of values that the vps sources hold. That widens where those values sit. The advisor decides, or a challenged brief, whether each cluster gets its own sops source.
- Changing a sops source changes its sealed copies, and owner-relay reseals them.
- Nothing in this change seals or applies a secret. The sealed copies arrive in a later change.
- The `sealed-secret-delivery` flag, off in nonprod and prod, has Argo CD deliver each environment's `infra/environments/<env>/sealed` directory. The AppProject admits only the namespaces that the environment lists, and that Application never prunes, so a file removed from git leaves its secret in place.

## Open questions

- Which clusters hold the backup write key. The brief names both clusters. The data-lead's count of three sealed secrets names one copy of the backup write key. The answer sets which SealedSecret documents the later change commits.
- Whether a reseal may run as a named recovery step, although the owner direction allows one hand step only. The advisor decides, or a challenged brief.
- Whether nonprod and prod keep the vps sops sources or take their own. The advisor decides, or a challenged brief.
- Acceptance. This ADR stays proposed until the advisor accepts it. [The owner keeps only money](../decisions/0222-the-owner-keeps-only-money.md) gives the owner only spend, buy and account items.

## Refinement, 2026-12-24: the backup write key of nonprod and prod is not sealed into git

While the exception holds, the backup write key of kore-nonprod and kore-prod is not sealed into git. The exception is in [The backup write key is a recorded exception to secrets living only in the store](../domains/data-protection/decisions/0397-the-backup-write-key-is-a-recorded-exception-to-secrets-living-only-in-the-store.md). The owner answered on 2026-12-24 that each key is never in git. The DNS-01 part of this record stays.

A person writes each Secret by hand on kore-nonprod and kore-prod. This is an exception to the owner direction of 2026-12-12. The direction is in [Decision: Which route carries a merge to main to kore-nonprod and kore-prod through Argo CD alone?](https://github.com/corekraft/kore/issues/5136). That direction says that no person converges these clusters by hand. The exception holds only while this key exception holds, because the secrets store cannot serve the key to these jobs yet.
