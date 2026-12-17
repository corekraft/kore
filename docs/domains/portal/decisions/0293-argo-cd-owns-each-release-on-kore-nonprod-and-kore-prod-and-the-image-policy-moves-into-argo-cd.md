---
status: proposed
summary: Argo CD owns each release on kore-nonprod and kore-prod, with sync waves that keep the fail-closed order, and the image policy moves into Argo CD under the image trust authority; digests reach git only through a judged digest pull request.
date: 2026-12-17
last-verified: 2026-12-17
---

# ADR 0293: Argo CD owns each release on kore-nonprod and kore-prod, and the image policy moves into Argo CD

Source: [`infra/plans/15-next-horizon.md` § Step 5](../../../../infra/plans/15-next-horizon.md#step-5-platform-argo-cd-delivery-from-git)

Refines: [Deliver platform configuration through the platform Argo CD](0043-platform-configuration-through-argo-cd.md)

## Context

[Deliver platform configuration through the platform Argo CD](0043-platform-configuration-through-argo-cd.md) keeps `kore-image-policy` with `kore`. Therefore the tool that deploys cannot change which signatures the policy trusts ([The image trust authority](../../images/decisions/0028-image-trust-authority.md)). Every other configuration-phase release already moves to the platform Argo CD.

The core releases and the image policy still change only when someone runs `kore platform up`. So kore-nonprod and kore-prod converge only when a person or a runner acts. The owner chose the route on the decision for [Which route carries a merge to main to kore-nonprod and kore-prod through Argo CD alone](https://github.com/corekraft/kore/issues/6034). The standing direction is: no agent kubeconfig, no hand converge, and changes reach nonprod and prod only through git and Argo CD.

The amendment in [Deliver platform configuration through the platform Argo CD](0043-platform-configuration-through-argo-cd.md) adds no sync wave. The fail-closed order needs one, so this decision refines that amendment.

## Decision

- **Argo CD owns each release on kore-nonprod and kore-prod.** Argo CD owns each release that `kore` installs on those two environments. That includes the core releases and the image policy. Each one is an Argo CD Application that syncs from git. `kore` does not run Helm on those releases after the handover.
- **Sync waves keep the fail-closed order.** Argo CD syncs the image policy first, so the trust is in force before any workload that it admits. Argo CD starts a later wave only after the wave before it reports synced and healthy. The sync waves refine the amendment that adds no sync wave.
- **The image policy moves into Argo CD, and the image trust authority keeps the trust.** `kore-image-policy` is no longer excluded from Argo CD. Who may sign is still set by [The image trust authority](../../images/decisions/0028-image-trust-authority.md). Each change to the trusted signers is a reviewed change in git. Argo CD renders what git says. It does not decide which signatures to trust.
- **Digests reach git only through a digest pull request.** A digest pull request takes its digests from one complete lock set. That set holds the six lock assets of one release. Each asset has its sha256 digest and signer, as `kore platform digest-pr` prints them. A judge merges it on green.
- **Source of each Application.** The public repository is the source of intent and of the digests. Each Application names its source by kind: git or an OCI artifact. Where a release needs a composed value, its Application syncs from a source that only the composing API writes to, and each revision in that source names the public commit it comes from. The kind of source for each release is decided in the record on the delivery source of each release.
- **Nonprod first.** The flag `argocd-core-sync-waves` turns on in nonprod only after a recorded nonprod proof that keeps the fail-closed order. Prod follows only after that proof.
- **The kore-rendered values follow git too.** The `features` maps and the `releaseValues` that `kore` renders for `kore-config-delivery` reach the clusters through git. A separate ticket in this chain makes that true. Where a composed value is needed, the source is the one in the bullet Source of each Application.
- **The way back.** Turning the flag off returns the release order to the one before sync waves. A git revert of the digest pull request restores the previous digests in git, and Argo CD syncs that revert.
- **Owner review before merge.** Each prod-path pull request in this chain goes to owner-main with its render diff before it merges. The change-over of each environment to Argo CD is one `kore platform up` per environment. Nobody runs it until the owner says yes.

## Consequences

- The core releases and the image policy converge from git on kore-nonprod and kore-prod. Argo CD corrects drift in them without a `kore platform up`.
- A revert does not undo a sync that Argo CD has already made. The way back for a synced change is a new revert commit, which Argo CD then syncs.
- Each sync wave adds a wait. A stalled wave holds back the releases after it. The fix is a git change or the way back above.
- Prod receives no change before nonprod has a recorded proof.
- The platform Argo CD holds cluster-wide rights on nonprod and prod. Its access stays limited as [Deliver platform configuration through the platform Argo CD](0043-platform-configuration-through-argo-cd.md) requires.
- The status stays `proposed` until the judge merges the change that carries this record, as the amendments of the decision it refines do.
