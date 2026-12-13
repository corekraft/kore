---
status: proposed
summary: In nonprod and prod only, a pod pulls a public app image from ghcr.io by digest, with no copy, no node certificate and no pull secret, behind a new flag that is off; the judge's bump check becomes the only signature gate and runs cosign verify on each digest.
date: 2026-12-12
last-verified: 2026-12-12
---

# ADR 0266: A managed pod pulls an app image from ghcr.io by digest

Source: [`infra/plans/23-undercurrent-on-corekraft.md` § Undercurrent inside, canary on](../../../../infra/plans/23-undercurrent-on-corekraft.md#undercurrent-inside-canary-on)

Refines: [The platform bumps the app record and the judge merges it dark](0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md)

## Context

The advisor ruled on route B in [Wayfinder: Undercurrent up on kore-prod and kore-nonprod today](https://github.com/corekraft/kore/issues/5108). The ruling is [the advisor ruling on route B](https://github.com/corekraft/kore/issues/5108#issuecomment-7659600453). It follows [the advisor decision on the image delivery route](https://github.com/corekraft/kore/issues/5108#issuecomment-7659389014), which made the packages public and chose the update path.

The design in [feat(delivery): pass the release repository of each app while app-delivery is on](https://github.com/corekraft/kore/issues/4036) sends each app image through the cluster registry. The platform copies a signed digest into the registry. The chart then pulls it from the registry address of the environment. In nonprod and prod, that design needs four things that do not exist:

- A copy step.
- A registry certificate on each node.
- A pull secret.
- The flags `golden-path-app-images` and `app-image-trust`. Neither flag applies to those two environments.

The packages `frontend` and `bff` of corekraft/undercurrent are public. The repository is public, so the images hold nothing that its source does not hold.

## Decision

- **Route B.** In nonprod and prod only, the pod of a managed environment pulls an app image from ghcr.io by digest. The chart does not use the registry address for these images. This reverses the registry design of [feat(delivery): pass the release repository of each app while app-delivery is on](https://github.com/corekraft/kore/issues/4036) for these two environments. It does not change local, vps or managed-example.
- **No credential.** A node pulls `frontend` and `bff` with no pull secret and no registry certificate, because both packages are public.
- **A new flag holds the chart change.** The flag is off in every overlay. It applies to nonprod and prod only. It does not apply to local, vps or managed-example. With the flag off, the render is the same as on main.
- **The flag arrives with the chart change.** The pull request that adds the chart change also adds the flag to the catalog. The flag turns on only after the proof below has a recorded outcome.
- **The judge becomes the only signature gate.** Today the `cosign verify` of the copy step is the only signature check for an Undercurrent digest. The `app-*` admission policy does not render for these environments, and the platform policy runs in warn mode. Route B drops the copy step, and that check goes with it. So the bump check of the judge must run `cosign verify` on each digest, against the trust subject, before `app-delivery` turns on in nonprod or prod. 
- **The judge checks the digest where it lives.** The bump check looks at the digest by its ghcr.io path and its signature. It no longer checks that the digest exists in the vps registry.
- **The signed subject uses the commit form of the workflow.** The trust subject is `https://github.com/corekraft/undercurrent/.github/workflows/<publish workflow>@<40 hex commit>`. It is not the tag form, because someone can move a tag. The lock path accepts the same commit form. The lock path accepts the same commit form.
- **The subject goes into both overlays.** A change adds this subject to `trust.subjects` of both overlays. If the publish workflow signs under a ref and not a commit, the live `cosign verify` shows it. The subject then follows the real certificate subject.
- **Route A stays the fallback.** Route A keeps the registry copy and is not built now. A private package, an image with non-public content, or a charge for public packages makes route A the route again.

## Proof

A throwaway pod on a kore-nonprod node and a throwaway pod on a kore-prod node each pull a public ghcr.io image by digest. Owner-relay runs this, because node access needs it. A successful pull shows that egress to ghcr.io works. The run deletes each pod. The run records its outcome before the flag turns on. Turning the flag on is a separate step.

## Consequences

- Nonprod and prod need no copy step, no node certificate and no pull secret for an app image.
- The bump check of the judge carries the whole signature gate for these digests. A bump that fails `cosign verify` does not merge.
- A tag move cannot change what the trust subject accepts, because the subject names a commit.
- Each node needs egress to ghcr.io. The proof run shows it before the flag turns on.
- Local, vps and managed-example keep the registry design with no change.
- Each step reverses in one pull request: the flag, the `trust.subjects` line and the `applies` entry.
