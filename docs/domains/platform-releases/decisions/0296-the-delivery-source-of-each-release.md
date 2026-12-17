---
status: accepted
summary: The composing API renders each release, signs it and pushes it as an OCI artifact to Kore's in-cluster registry, and Argo CD syncs that artifact by digest. The composing API checks the signature before it writes the digest to git, so a bad signature stops the delivery.
date: 2026-12-17
last-verified: 2026-12-17
---

# ADR 0296: The delivery source of each release

Accepted by owner-main on 2026-12-17, on the owner's choice of route 3 and of the in-cluster registry.

Source: [Which source does Argo CD sync for each release, and who writes it](https://github.com/corekraft/kore/issues/6314)

## Context

[Deliver platform configuration through the platform Argo CD](../../portal/decisions/0043-platform-configuration-through-argo-cd.md) makes Argo CD apply each release. That record does not say what Argo CD reads. The composing API builds each release. The release needs a source that Argo CD can sync, that carries a digest, and that a person can audit.

Argo CD v3.6.1 is the pinned version. Its [OCI source documents](https://argo-cd.readthedocs.io/en/release-3.6/user-guide/oci/) show that Argo CD syncs an OCI artifact as a source. The guestbook example pushes a directory of plain manifests with `oras push`, and the Application uses `path: .`. So v3.6.1 syncs plain manifests from an OCI source, not only Helm charts. The same page accepts a digest in `targetRevision`.

The [image trust authority](../../images/decisions/0028-image-trust-authority.md) names the signers that the cluster trusts. [The registry address is a per-environment platform variable](../../images/decisions/0031-registry-address-platform-variable.md) names the registry address in one variable, `registry.address`. The nonprod and prod overlays set it to `10.43.0.50:5000`. The registry is the `oci-registry` component in the `kore-registry` namespace. It keeps images private by default, it costs nothing, and Argo CD pulls from it inside the cluster.

## Decision

- **The composing API renders each release, signs it, and pushes it as an OCI artifact to `oci-registry`.** The artifact holds the plain manifests of one release and nothing else. The composing API is the only writer.
- **Only the composing API identity may push.** The registry grants writes only to the `kore-push` identity. The composing API holds that identity. Every other identity gets a refusal on a write.
- **Argo CD reads with its own read-only identity.** The registry grants reads to any authenticated identity. A read identity cannot write. Argo CD gets this read-only pull credential through the secrets API route. Git never carries it.
- **Argo CD syncs the artifact by digest.** Each Application names the digest of its artifact in `targetRevision`. Argo CD only synchronizes. It does not render, and it chooses no digest beyond the one that git names.
- **Each environment composes the same signed release.** The composition happens at deploy time. It is not a build. Each environment artifact names the same image digests and chart digests from the signed release. Only the environment values differ.
- **The artifact records its release.** The artifact records the release that it comes from. Prod gets an artifact composed from exactly the release that passed nonprod.
- **The signature check runs before sync.** The composing API checks the artifact signature against the trust authority before it writes the digest to git. If the check fails, no digest reaches git, and nothing syncs. The cluster's image admission also rejects any image that the trust authority did not sign. This record does not claim that Argo CD checks the artifact signature itself.
- **The artifact names its public commit.** Each artifact carries the standard `org.opencontainers.image.revision` annotation. The annotation holds the public commit that the artifact comes from. The [OCI annotation specification](https://github.com/opencontainers/image-spec/blob/main/annotations.md) defines it. The [OCI source documents](https://argo-cd.readthedocs.io/en/release-3.6/user-guide/oci/) show that Argo CD displays these annotations.
- **Secrets stay references.** The artifact holds the names of secrets and the store that holds their values. It never holds a secret value. This rule applies to each third-party chart value too.
- **Argo CD trusts the registry certificate.** The cluster CA, `kore-registry-ca`, issues the registry certificate. Argo CD must trust that CA through `argocd-tls-certs-cm`. The [declarative setup documents](https://argo-cd.readthedocs.io/en/release-3.6/operator-manual/declarative-setup/) describe that ConfigMap for repository servers. The platform adds the trust before the first sync. The cluster check confirms that the trust covers OCI pulls on v3.6.1.
- **Retention deletes a digest only when no Application names it.** The registry deletes a digest only when git names no digest for it on kore-nonprod or kore-prod. It also keeps each digest at least 30 days after git last names it. The registry always keeps the last 10 digests for each environment.
- **Nonprod first.** The first artifact goes to kore-nonprod. Prod follows only after a recorded nonprod proof.
- **The composing API reads only git and the signed release.** It reads git at a named public commit and the signed release. It holds no other input.
- **After the merge, nobody pushes an artifact until the cluster check passes.** Nobody pushes an artifact until the cluster check of the CA trust for OCI pulls on Argo CD v3.6.1 passes on nonprod.
- **After a cluster loss, the composing API renders the artifact again from git.** The artifact copies what git names. The registry does not hold the record of a release.

## Fallback

The GitHub Container Registry, `ghcr.io`, is the fallback home for the artifact. The fallback applies to a hard blocker only. A hard blocker is one of two cases. Argo CD cannot reach `oci-registry` over TLS after the CA trust is in place. Or the composing API cannot push to it safely.

On a hard blocker, ask owner-main first. Do not move to GHCR before owner-main answers.

GHCR stays the home of signed app and platform images. If owner-main chooses the fallback, the artifact goes to GHCR as a private package. Then check the cost again.

GitHub's [billing page for GitHub Packages](https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-packages/about-billing-for-github-packages) says that container registry storage and bandwidth are free now. It also says that GitHub gives one month's notice before a change. The organization is on the GitHub Free plan. Checked on 2026-12-17.

## Why the other routes were not chosen

- **A thin private git repository for each app.** It works. Argo CD reads private git repositories with a [repository credential](https://argo-cd.readthedocs.io/en/release-3.6/user-guide/private-repositories/). It adds one repository and one credential for each app. It also adds a second git history beside the public one. The owner does not want an extra repository.
- **One private shadow repository.** It also works, with the same credential. It adds a git repository. The audit of that repository must compare each push with the composing API. Its commits name the public commit by convention only. A digest names the artifact exactly.
- **A Config Management Plugin sidecar that calls the composing API at sync time.** The [sidecar plugin](https://argo-cd.readthedocs.io/en/release-3.6/operator-manual/config-management-plugins/) runs its `generate` step inside the repo-server. A sync then depends on the composing API being up. The rendered output sits in a cache. The [Redis cache is disposable](https://argo-cd.readthedocs.io/en/release-3.6/operator-manual/high_availability/) note says the cache can be rebuilt. The output is not a stored artifact that a digest names.

## Consequences

- The way back for a bad release is a git change that names the previous digest. Argo CD then syncs that digest. A sync that Argo CD has already made stays made. The change of the digest does not undo it.
- The composing API holds the push identity for the registry and the signing identity. Its access stays limited to that registry and that signer.
- Owner-main accepted this record on 2026-12-17. The judge merges the change that carries it.

## Acceptance criteria

- A check before sync refuses an artifact whose image digests or chart digests differ from the signed release that it records. The test is `refuses an artifact whose digests differ from its signed release`. The test is a later ticket.
- Prod syncs only an artifact composed from the release that passed nonprod. The test is `syncs prod only the artifact of the release that passed nonprod`. The test is a later ticket.
