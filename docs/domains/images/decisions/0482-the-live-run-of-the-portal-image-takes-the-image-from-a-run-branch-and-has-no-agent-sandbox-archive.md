---
status: accepted
summary: For the portal pull request, the live run takes the local portal image from a temporary run branch and has no agent-sandbox archive; the exception ends when that pull request merges.
date: 2026-12-31
last-verified: 2026-12-31
---

# ADR 0482: The live run of the portal image takes the image from a run branch and has no agent-sandbox archive

Source: [fix(deps): pin glob, js-yaml and ws past the new scan advisories](https://github.com/corekraft/kore/pull/9842) and its live-run proof on kore-local

## Context

The code change of pull request [fix(deps): pin glob, js-yaml and ws past the new scan advisories](https://github.com/corekraft/kore/pull/9842) changes seven code files. They are `images/backstage/package.json`, `images/backstage/package-lock.json`, `images/backstage/src/advisory-pins.test.js`, `images/backstage/src/cross-spawn-pin.test.js`, `images/backstage/src/glob-pin.test.js`, `images/backstage/src/lock-copies.test-support.js` and `tools/kore/package-lock.json`. It moves the portal image to newer dependency versions. Main keeps the old portal image pinned. The live run must prove the new image on kore-local.

`kore local up` has no path for a platform image. It builds and signs application images and records their digests in `.kore/state/environments/local/local-images.lock.json`. Platform image digests stay in committed chart values, such as `infra/environments/common/values/platform-backstage.yaml`. The live run therefore changes only that portal image line on a temporary run branch.

The run branch goes to origin because local Argo CD reads its revision from GitHub. The branch never merges. After the way back, it goes away. `infra/catalog/images.lock.json` and the main branch keep their values.

The portal is a platform component on kore-local. No agent sandbox runs the portal, so the proof has no agent-sandbox archive.

The record goes into pull request [fix(deps): pin glob, js-yaml and ws past the new scan advisories](https://github.com/corekraft/kore/pull/9842). It covers three live runs: the second started at 2026-12-31 03:39:46Z, the third started at 04:22:00Z and the fourth started at 08:04:00Z. The first owner word came on 2026-12-31 at 03:26:12Z: [The word of the platform owner for the exception of this pull request](https://github.com/corekraft/kore/pull/9842#issuecomment-8244468010). It names the second live run (start 03:39:46Z) only. The second owner word came on 2026-12-31 at 13:01:45Z: [The second word of the platform owner for the exception of this pull request](https://github.com/corekraft/kore/pull/9842#issuecomment-8254707330). It names the third live run (start 2026-12-31 04:22:00Z) and the fourth live run (start 08:04:00Z), with the fourth run as the proof. The second word came after the third live run (start 04:22:00Z) and the fourth live run (start 08:04:00Z). The third and fourth runs started before the word that names them, and the owner accepted them afterwards. It covers no further run. The proof for this pull request is the fourth live run only; the other live runs are history. The proof comment of each live run names its head, its image and its tree. A record-only commit changes no file under `images/backstage`.

The record keeps the same safety pattern in the pull request body, the commit trailer and the declaration.

## Decision

- **Only pull request [fix(deps): pin glob, js-yaml and ws past the new scan advisories](https://github.com/corekraft/kore/pull/9842), and the exception ends when it merges.** During the live run, the run takes the locally built portal image from a run branch. `kore local up` has no path for a platform image. The run branch changes only the portal image line and uses the signed local digest. The branch never merges; delete it after the way back. `infra/catalog/images.lock.json` and the main branch stay unchanged.
- **Exception.** This record is an exception, permitted by the owner of the platform on `2026-12-31`. The first live run came before any word of the owner. This record does not cover that run, and that run is no part of the proof. The first owner word came on 2026-12-31 at 03:26:12Z: [The word of the platform owner for the exception of this pull request](https://github.com/corekraft/kore/pull/9842#issuecomment-8244468010). It names the second live run (start 03:39:46Z) only. The third live run (start 04:22:00Z) and the fourth live run (start 08:04:00Z) started before the word that names them. The owner accepted them afterwards. The second word came on 2026-12-31 at 13:01:45Z: [The second word of the platform owner for the exception of this pull request](https://github.com/corekraft/kore/pull/9842#issuecomment-8254707330). It names the third live run (start 2026-12-31 04:22:00Z) and the fourth live run (start 08:04:00Z), with the fourth run as the proof. The second word came after the third live run (start 04:22:00Z) and the fourth live run (start 08:04:00Z). The second word says:

  > Yes. My exception for pull request 9842 also covers the third and the fourth test run, with the fourth run as the proof.
- **Rules it departs from: the release lock and its principle.** It departs from the invariant [A local build never alters the release lock](../CHARTER.md#invariants) in [Images: supply and trust](../CHARTER.md). It departs also from the principle it comes from. That principle is [Deploy often from one trusted release](../../../principles/platform/deploy-often-from-one-trusted-release.md). kore-local ran a locally built image that is not the release image. The local signature stays in the local cluster, and the local digest stands in one values line on a temporary branch on origin. The branch never merges, and the run deletes it after the way back.
- **Rules it departs from: the runtime proof and the sandbox.** It departs from two sentences of [Try it, then observe it](../../../principles/testing/try-it-then-observe-it.md#the-runtime-proof). The run is on kore-local and not in an agent sandbox. So the proof links no archive of a sandbox. The reason stands in the record: no agent sandbox runs the portal.
- **The owner words cover both.** The question named test runs on the local test system. [The word of the platform owner for the exception of this pull request](https://github.com/corekraft/kore/pull/9842#issuecomment-8244468010) came on 2026-12-31 at 03:26:12Z and holds the question. It names the second live run (start 03:39:46Z) only. [The second word of the platform owner for the exception of this pull request](https://github.com/corekraft/kore/pull/9842#issuecomment-8254707330) came on 2026-12-31 at 13:01:45Z and names the third live run (start 2026-12-31 04:22:00Z) and the fourth live run (start 08:04:00Z), with the fourth run as the proof. The second word came after the third and the fourth live run; the third and fourth runs started before the word that names them, and the owner accepted them afterwards.
- **Checks stay on.** The image stays pinned by digest. The normal local signer signs it. Signature checks, image policy, Argo CD delivery and the feature flags stay as they are. The run never hand edits a workload and never switches off a check. If a check refuses the image, the run stops and goes back.
- **Both users appear in the proof.** The proof shows the inside user and the outside user with a screenshot on the new image and on the old image. The inside user is a made-up operator who signs in and gets the answer of the portal. The portal has no screen of its own on kore-local, so the output of the delivery check shows the delivered service. The outside user has no sign-in and sees the sign-in page. The screenshots show no name, no token, no cookie and no address bar.
- **The declaration came late.** The ticket [fix(deps): clear the check scan with glob 15.0.5, js-yaml 4.3.3 and ws 8.23.2 in backstage and tools/kore](https://github.com/corekraft/kore/issues/9840) declared no runtime proof before the work started. This record named both users from its first commit, before the second live run. The [declaration on the ticket](https://github.com/corekraft/kore/issues/9840#issuecomment-8254912459) came after the fourth live run. No word of the owner covers this delay.
- **No agent-sandbox archive.** The proof has no agent-sandbox archive because the portal is a platform component on kore-local. No agent sandbox runs the portal.
- **Lasting repair.** The lasting repair is the ticket below (needs-triage). That ticket removes the need for a run branch.
  > [kore local up can run a locally built platform image from its local state file, with no change of a committed value](https://github.com/corekraft/kore/issues/9861)

## Reasons

- The old image and the new image must pass the same checks on kore-local with the normal local signer, policy and delivery path. A hand edit of a workload or a disabled check would prove less.
- Platform image digests live in committed chart values. A local override in a committed file would change main. A temporary run branch keeps main and the image lock clean.
- The portal is a platform component on kore-local, so the proof cannot include an agent-sandbox archive. The missing archive is a fact of this component, not a gap in the run.

## Consequences

- Each temporary run branch leaves one local registry manifest and its signature after cleanup. The host image stays until pull request [fix(deps): pin glob, js-yaml and ws past the new scan advisories](https://github.com/corekraft/kore/pull/9842) merges. The lasting repair can remove this residue.
- Pull request [fix(deps): pin glob, js-yaml and ws past the new scan advisories](https://github.com/corekraft/kore/pull/9842) moves no portal digest into a running environment. No cluster runs the new portal image until a later change moves the digest in its environment.
- The safety pattern is `no-behaviour-change`, with the live run as proof. A revert returns main to the old image. Each environment keeps the old digest until a later move.
- The lasting repair ticket must land before another platform image live run needs a run branch. This record applies only to pull request [fix(deps): pin glob, js-yaml and ws past the new scan advisories](https://github.com/corekraft/kore/pull/9842). Another platform image live run that needs a run branch needs its own decision, or the lasting repair first.
- This record ends when pull request [fix(deps): pin glob, js-yaml and ws past the new scan advisories](https://github.com/corekraft/kore/pull/9842) merges. It covers no other change.
