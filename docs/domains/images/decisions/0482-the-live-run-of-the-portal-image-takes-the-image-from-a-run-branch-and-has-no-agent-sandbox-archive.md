---
status: accepted
summary: For the portal pull request, the live run takes the local portal image from a temporary run branch and has no agent-sandbox archive until the lasting local-state repair lands.
date: 2026-12-31
last-verified: 2026-12-31
---

# ADR 0482: The live run of the portal image takes the image from a run branch and has no agent-sandbox archive

Source: [fix(deps): pin glob 15.0.5, js-yaml and ws past the new scan advisories](https://github.com/corekraft/kore/pull/9842) and its live-run proof on kore-local

## Context

The code change of pull request [fix(deps): pin glob 15.0.5, js-yaml and ws past the new scan advisories](https://github.com/corekraft/kore/pull/9842) changes five files. It moves the portal image to newer dependency versions. Main keeps the portal image pinned to `ghcr.io/corekraft/kore/backstage@sha256:a47f1b52eb19b2619305bf35c179885472a4b5fc50b4e9dd8c2fee5ececdd866`. The live run must prove the new image on kore-local.

`kore local up` has no path for a platform image. It builds and signs application images and records their digests in `.kore/state/environments/local/local-images.lock.json`. Platform image digests stay in committed chart values, such as `infra/environments/common/values/platform-backstage.yaml`. The live run therefore changes only that portal image line on a temporary run branch.

The run branch goes to origin because local Argo CD reads its revision from GitHub. The branch never merges. After the way back, it goes away. `infra/catalog/images.lock.json` and the main branch keep their values.

The portal is a platform component on kore-local. No agent sandbox runs the portal, so the proof has no agent-sandbox archive.

The record goes into pull request [fix(deps): pin glob 15.0.5, js-yaml and ws past the new scan advisories](https://github.com/corekraft/kore/pull/9842) as a second commit. That commit changes no file under `images/backstage`. The tree hash of `images/backstage` stays `b0ef8a8aa63457d1aa74e192c3b1aaccad73e83e` from `d2280a92c8dac62964a55a5785081d4072c26508` to the new head. The image `sha256:b3dfe9cb626b7dcbd4bb90a09f04fec491470e3a553ec71ffb56c5208262013b` stays the image of the new head. The second live run uses the new head.

The second commit keeps the same safety pattern in the pull request body, the commit trailer and the declaration.

## Decision

- **Only pull request [fix(deps): pin glob 15.0.5, js-yaml and ws past the new scan advisories](https://github.com/corekraft/kore/pull/9842), until it merges.** During the live run, the run takes the locally built portal image from a run branch. `kore local up` has no path for a platform image. The run branch changes only the portal image line and uses the signed local digest. The branch never merges; delete it after the way back. `infra/catalog/images.lock.json` and the main branch stay unchanged.
- **Exception.** This record is an exception, permitted by the owner of the platform on `2026-12-31`. Until that word exists, this record stays open and permits no run. The exception also covers the first live run on run commit `331a2eec1814d85d279233757a9b9e226b6796be` from 00:42Z to 01:03Z.
- **Rules it departs from.** It departs from the invariant [A local build never alters the release lock](../CHARTER.md#invariants) in [Images: supply and trust](../CHARTER.md). The local signature and the local digest stay in the local cluster. It departs from the archive line of [Try it, then observe it](../../../principles/testing/try-it-then-observe-it.md#the-runtime-proof): the pull request links the archive of the agent sandbox.
- **Checks stay on.** The image stays pinned by digest. The normal local signer signs it. Signature checks, image policy, Argo CD delivery and the feature flags stay as they are. The run never hand edits a workload and never switches off a check. If a check refuses the image, the run stops and goes back.
- **Both users appear in the proof.** The proof shows the inside user and the outside user with a screenshot on the new image and on the old image. The inside user is a made-up operator who signs in and gets the answer of the portal. The portal has no screen of its own on kore-local, so the output of the delivery check shows the delivered service. The outside user has no sign-in and sees the sign-in page. The screenshots show only made-up names, with no token and no address bar with a code.
- **No agent-sandbox archive.** The proof has no agent-sandbox archive because the portal is a platform component on kore-local. No agent sandbox runs the portal.
- **Lasting repair.** The lasting repair is the ticket below (needs-triage). That ticket removes the need for a run branch.
  > [kore local up can run a locally built platform image from its local state file, with no change of a committed value](https://github.com/corekraft/kore/issues/9861)

## Reasons

- The old image and the new image must pass the same checks on kore-local with the normal local signer, policy and delivery path. A hand edit of a workload or a disabled check would prove less.
- Platform image digests live in committed chart values. A local override in a committed file would change main. A temporary run branch keeps main and the image lock clean.
- The portal is a platform component on kore-local, so the proof cannot include an agent-sandbox archive. The missing archive is a fact of this component, not a gap in the run.

## Consequences

- The temporary run branch leaves one local registry manifest and its signature after cleanup. The host image stays until pull request [fix(deps): pin glob 15.0.5, js-yaml and ws past the new scan advisories](https://github.com/corekraft/kore/pull/9842) merges. The lasting repair can remove this residue.
- Pull request [fix(deps): pin glob 15.0.5, js-yaml and ws past the new scan advisories](https://github.com/corekraft/kore/pull/9842) moves no portal digest into a running environment. No cluster runs the new portal image until a later change moves the digest in its environment.
- The safety pattern is `no-behaviour-change`, with the live run as proof. A revert returns main to the old image. Each environment keeps the old digest until a later move.
- The lasting repair ticket must land before another platform image live run needs a run branch. Until then, this record applies only to pull request [fix(deps): pin glob 15.0.5, js-yaml and ws past the new scan advisories](https://github.com/corekraft/kore/pull/9842).
- This record ends when pull request [fix(deps): pin glob 15.0.5, js-yaml and ws past the new scan advisories](https://github.com/corekraft/kore/pull/9842) merges. It covers no other change.
